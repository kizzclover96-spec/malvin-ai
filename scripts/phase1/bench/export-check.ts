import { isRecord } from '../../../supabase/functions/_shared/http.ts';

// Receipt lookup only. No package bytes, grant, bearer token or MSS state goes to firmware.
export function checkExport(device:string, uid:string, digest:string, entries:unknown[], ledger:unknown,
  receipt:unknown, registry:unknown, policy:unknown, now:number) {
  const deny = () => { throw new Error('Unconfirmed development export'); };
  if (!/^[a-f0-9]{32}$/.test(device) || !uid || !/^[a-f0-9]{64}$/.test(digest) ||
      !isRecord(ledger) || !isRecord(ledger.devices) || ledger.version!==1 ||
      typeof ledger.floor!=='number' || !Number.isSafeInteger(now) || now<ledger.floor) return deny();
  const entry=entries.find(x=>isRecord(x)&&x.device===device), record=ledger.devices[device];
  if (!isRecord(entry)||entry.revoked===true||entry.firebaseUid!==uid||
      typeof entry.owner!=='string'||!/^[a-f0-9]{32}$/.test(entry.owner)||
      !isRecord(record)||record.active!==true||record.revoked===true||
      typeof record.receiptDigest!=='string'||!/^[0-9a-f]{64}$/.test(record.receiptDigest)) return deny();
  if (!isRecord(receipt)||receipt.user_id!==uid||receipt.package_sha256!==digest||
      receipt.status!=='completed'||typeof receipt.completed_at!=='string'||
      typeof receipt.assistant_id!=='string'||!receipt.assistant_id||
      !isRecord(registry)||registry.user_id!==uid||registry.status!=='active'||
      registry.assistant_id!==receipt.assistant_id||!isRecord(policy)||policy.enabled!==true||
      typeof policy.mode_id!=='string'||policy.mode_id!==receipt.mode_id||
      !Number.isSafeInteger(policy.policy_version)||policy.policy_version!==receipt.policy_version) return deny();
  const age=now-Date.parse(receipt.completed_at);
  if (!Number.isFinite(age)||age<0||age>=120000) return deny();
  return {device, owner:entry.owner, assistantId:receipt.assistant_id, sha256:digest};
}
