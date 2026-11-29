// Read-only visitor link proof: bare/versioned URLs and exact zone redirects.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {mediaInventory} from './marchand-media-host.mjs';
import {verifyPublishedUrls} from './stage-marchand-media.mjs';
try{
 const root=resolve(process.argv[2]||'.'),read=p=>JSON.parse(readFileSync(join(root,p)));
 const inventory=mediaInventory(read('scripts/marchand-external-media.json'),read('data/marchand-photo-library.json'));
 const references=['data/marchand-photos.json','data/marchand-game-photos.json','data/marchand-stories.json'].map(read);
 const urls=await verifyPublishedUrls({inventory,references},Object.keys(inventory),fetch,true);
 mkdirSync('browser-results',{recursive:true});
 writeFileSync('browser-results/marchand-delivery.json',JSON.stringify({status:'PASS',objects:Object.keys(inventory).length,actualUrls:urls,redirects:'EXACT_CANONICAL_R2_WITH_QUERY',cacheBusting:false},null,2)+'\n');
 console.log(`PASS: ${urls} actual media URLs/redirects match ${Object.keys(inventory).length} approved objects.`);
}catch(error){console.error(error.message);process.exitCode=1;}
