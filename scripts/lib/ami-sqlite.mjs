// Developer-only plaintext SQLite/FTS5 reference adapter. Synthetic data only.
// Not imported by the website, not an Android database or an encryption implementation.
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,realpathSync,lstatSync,existsSync} from 'node:fs';
import path from 'node:path';
import {DEFAULT_MEMORY_POLICY} from '../../src/studio/ami/types.ts';
import {normalize} from '../../src/studio/ami/validation.ts';

export class SyntheticSqliteAmiStore {
  constructor(file,{syntheticEvaluation=false}={}) {
    if(syntheticEvaluation!==true)throw Error('Synthetic evaluation opt-in required');
    const root=path.resolve('.local/ami-eval');mkdirSync(root,{recursive:true});
    if(lstatSync(root).isSymbolicLink()||realpathSync(root)!==root)throw Error('Evaluation root cannot be a redirected path');
    const absolute=path.resolve(file);
    if(path.dirname(absolute)!==root||!/^fixture-[a-zA-Z0-9-]+\.sqlite$/.test(path.basename(absolute)))throw Error('Only named synthetic fixture files in .local/ami-eval are permitted');
    if(existsSync(absolute)&&lstatSync(absolute).isSymbolicLink())throw Error('Database cannot be a symlink');
    this.database=new DatabaseSync(absolute,{allowExtension:false});
    this.database.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=500;PRAGMA secure_delete=ON;');
    const version=this.database.prepare('PRAGMA user_version').get().user_version;
    if(version!==0&&version!==1){this.database.close();throw Error('AMI_SCHEMA_UNSUPPORTED');}
    if(version===0){
      const tables=this.database.prepare("select name from sqlite_master where name not like 'sqlite_%'").all();
      if(tables.length){this.database.close();throw Error('Refusing to initialize an existing unrelated database');}
      this.database.exec(`BEGIN IMMEDIATE;
        CREATE TABLE ami_namespaces(scope TEXT PRIMARY KEY,policy TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,clock INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE ami_records(scope TEXT NOT NULL REFERENCES ami_namespaces(scope),id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(scope,id));
        CREATE TABLE ami_receipts(scope TEXT NOT NULL REFERENCES ami_namespaces(scope),request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(scope,request_id));
        CREATE VIRTUAL TABLE ami_fts USING fts5(scope UNINDEXED,id UNINDEXED,topic,content);
        PRAGMA user_version=1;COMMIT;`);
    }
    if(this.database.prepare('PRAGMA quick_check').get().quick_check!=='ok'){this.database.close();throw Error('AMI_STORE_CORRUPT');}
    this.busy=false;
  }
  transaction(scope,body){
    if(this.busy)throw Error('AMI_STORE_BUSY');this.busy=true;
    const db=this.database,key=JSON.stringify([scope.ownerId,scope.assistantId]);
    try{
      db.exec('BEGIN IMMEDIATE');
      db.prepare('insert or ignore into ami_namespaces(scope,policy) values(?,?)').run(key,JSON.stringify(DEFAULT_MEMORY_POLICY));
      const bump=()=>db.prepare('update ami_namespaces set version=version+1 where scope=?').run(key);
      const tx={
        list:()=>db.prepare('select body from ami_records where scope=? order by id limit 1001').all(key).map(r=>JSON.parse(r.body)),
        put:item=>{
          if(item.ownerId!==scope.ownerId||item.assistantId!==scope.assistantId)throw Error('AMI_OWNER_SCOPE_MISMATCH');
          db.prepare('insert into ami_records(scope,id,body) values(?,?,?) on conflict(scope,id) do update set body=excluded.body').run(key,item.id,JSON.stringify(item));
          db.prepare('delete from ami_fts where scope=? and id=?').run(key,item.id);
          if(!item.deleted)db.prepare('insert into ami_fts(scope,id,topic,content) values(?,?,?,?)').run(key,item.id,item.topic,item.content);
          bump();
        },
        receipt:requestId=>{const r=db.prepare('select fingerprint,result from ami_receipts where scope=? and request_id=?').get(key,requestId);return r?{fingerprint:r.fingerprint,result:JSON.parse(r.result)}:undefined;},
        saveReceipt:(requestId,r)=>db.prepare('insert into ami_receipts(scope,request_id,fingerprint,result) values(?,?,?,?)').run(key,requestId,r.fingerprint,JSON.stringify(r.result)),
        receiptCount:()=>Number(db.prepare('select count(*) as count from ami_receipts where scope=?').get(key).count),
        policy:()=>JSON.parse(db.prepare('select policy from ami_namespaces where scope=?').get(key).policy),
        setPolicy:policy=>{db.prepare('update ami_namespaces set policy=? where scope=?').run(JSON.stringify(policy),key);bump();},
        version:()=>Number(db.prepare('select version from ami_namespaces where scope=?').get(key).version),
        observeTime:now=>{db.prepare('update ami_namespaces set clock=max(clock,?) where scope=?').run(now,key);return Number(db.prepare('select clock from ami_namespaces where scope=?').get(key).clock);},
        indexCandidates:query=>{
          const tokens=[...new Set(normalize(query).split(' ').filter(Boolean))].slice(0,30);
          if(!tokens.length)return db.prepare('select id from ami_records where scope=? limit 1000').all(key).map(r=>r.id);
          const expression=tokens.map(t=>'"'+t.replaceAll('"','""')+'"').join(' OR ');
          return db.prepare('select id from ami_fts where ami_fts match ? and scope=? limit 1000').all(expression,key).map(r=>r.id);
        },
      };
      const result=body(tx);if(result instanceof Promise)throw Error('AMI_ASYNC_TRANSACTION_UNSUPPORTED');
      db.exec('COMMIT');return structuredClone(result);
    }catch(error){try{db.exec('ROLLBACK');}catch{/* no transaction */}throw error;}
    finally{this.busy=false;}
  }
  close(){this.database.close();}
}
