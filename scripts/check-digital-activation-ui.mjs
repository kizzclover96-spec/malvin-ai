// Render the real Studio Button using the built production styles, without authentication.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { transform } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
await mkdir('.local/digital-ui', { recursive: true });
const compiled = await transform(await readFile('src/pages/assistant/ui.tsx','utf8'), { loader: 'tsx', jsx: 'automatic', format: 'esm' });
await writeFile('.local/digital-ui/ui.mjs', compiled.code);
const { Button } = await import('../.local/digital-ui/ui.mjs');
const css = (await readdir('dist/assets')).filter(file => file.endsWith('.css'));
const markup = theme => `<section class="${theme === 'dark' ? 'dark' : ''}"><div class="malvin-connect preview ${theme}"><h2>${theme} theme</h2>`
  + [false,true].map(disabled => renderToStaticMarkup(React.createElement(Button, { variant: 'primary', className: 'connect-primary', disabled }, 'Create API Key'))).join('') + '</div></section>';
const html = `<!doctype html><meta charset="utf-8"><title>Malvin Connect button visibility</title>`
  + css.map(file => `<link rel="stylesheet" href="${pathToFileURL(path.resolve('dist/assets',file)).href}">`).join('')
  + `<style>body{margin:0;padding:40px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;background:#aab9cc}.preview{padding:32px;border-radius:20px;min-height:240px}.preview.light{background:white;color:#0b1220;color-scheme:light}.preview.dark{background:#111827;color:white;color-scheme:dark}h2{font:600 24px sans-serif;margin-bottom:24px}.preview button{display:flex;margin-bottom:20px}#result{display:none}</style>`
  + markup('light') + markup('dark') + `<pre id="result"></pre><script>
const luminance = rgb => rgb.map(x => x/255).map(x => x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
const results = [...document.querySelectorAll('button')].map(button=>{
 const style=getComputedStyle(button), fg=style.color.match(/\\d+/g).map(Number), bg=style.backgroundColor.match(/\\d+/g).map(Number);
 const contrast=(Math.max(luminance(fg),luminance(bg))+.05)/(Math.min(luminance(fg),luminance(bg))+.05);
 return {theme:button.closest('.preview').classList.contains('dark')?'dark':'light',disabled:button.disabled,background:style.backgroundColor,color:style.color,contrast,height:button.getBoundingClientRect().height};
});
document.querySelector('#result').textContent=JSON.stringify(results);
</script>`;
const fixture = path.resolve('.local/digital-ui/preview.html');
await writeFile(fixture,html);
const chrome = process.env.MALVIN_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const screenshot = path.resolve('.local/digital-ui/buttons.png');
const result = spawnSync(chrome, ['--headless','--disable-gpu','--no-first-run','--no-default-browser-check',
  '--user-data-dir='+path.resolve('.local/digital-ui/profile'),'--allow-file-access-from-files','--window-size=1100,550','--virtual-time-budget=2000',
  '--screenshot='+screenshot,'--dump-dom',pathToFileURL(fixture).href], { encoding:'utf8',timeout:45000,maxBuffer:2e6 });
if (result.status !== 0) throw Error(result.error?.message || result.stderr);
const rows = JSON.parse(result.stdout.match(/<pre id="result">([^<]+)<\/pre>/)?.[1] ?? 'null');
if (!rows || rows.length !== 4 || rows.some(row => row.contrast < 4.5 || row.height < 44 || row.background === 'rgba(0, 0, 0, 0)')) throw Error('Button contrast/cascade failed: '+JSON.stringify(rows));
await writeFile('docs/benchmarks/digital-activation-ui.json',JSON.stringify({passed:true,scope:'actual Studio Button with production CSS in isolated headless Chrome fixture',results:rows},null,2)+'\n');
console.log('PASS production CSS: visible enabled/disabled buttons in light and dark themes; text contrast >= 4.5:1');
console.log(screenshot);
