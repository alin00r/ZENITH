import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve,relative,isAbsolute } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ConfigService } = require('@nestjs/config');
const { validateEnvironment } = require('../dist/config/environment');
const { ImageKitStorage } = require('../dist/uploads/imagekit-storage');
const db = require('../dist/database/data-source').default;
const config = new ConfigService(validateEnvironment({...process.env,MEDIA_STORAGE:'imagekit'}));
const remote = new ImageKitStorage(config);
const root = resolve(config.getOrThrow('STORAGE_PATH'));
let migrated=0,publicFiles=0,privateFiles=0;
const runner = db.createQueryRunner();
try {
  await db.initialize();await runner.connect();
  await runner.query("SELECT pg_advisory_lock(hashtext('imagekit-migration'))");
  const rows = await db.query('SELECT id,storage_key,kind,mime,bytes FROM uploads WHERE imagekit_file_id IS NULL ORDER BY created_at,id');
  for (const row of rows) {
    assert.match(row.storage_key,/^[a-f0-9-]{36}\.(?:webp|mp4)$/);
    const path=resolve(root,row.storage_key),rel=relative(root,path);
    assert.ok(!rel.startsWith('..')&&!isAbsolute(rel));
    const data=await readFile(path);assert.equal(data.length,row.bytes,'Stored file size changed before migration');
    const file=await remote.upload(data,row.storage_key,row.mime,row.kind,true);
    if(row.kind==='RECEIPT'){
      const raw=remote.url(row.storage_key,row.kind).split('?')[0];
      const denied=await fetch(raw,{signal:AbortSignal.timeout(15000)});
      assert.ok([401,403].includes(denied.status),'Receipt must not be publicly accessible');await denied.body?.cancel();
      assert.ok((await remote.read(row.storage_key,row.kind)).length>0,'Private receipt could not be retrieved');
    }else{
      const response=await fetch(remote.url(row.storage_key,row.kind),{method:'HEAD',signal:AbortSignal.timeout(15000)});
      assert.ok(response.ok,'Uploaded media is not reachable through the configured endpoint');
    }
    const result=await db.query('UPDATE uploads SET imagekit_file_id=$2 WHERE id=$1 AND imagekit_file_id IS NULL RETURNING id',[row.id,file.fileId]);
    if(result.length){migrated++;row.kind==='RECEIPT'?privateFiles++:publicFiles++;if(migrated%10===0)console.log(JSON.stringify({migrated,total:rows.length}));}
  }
  const [remaining]=await db.query('SELECT count(*)::int n FROM uploads WHERE imagekit_file_id IS NULL');
  console.log(JSON.stringify({migrated,publicFiles,privateFiles,remaining:remaining.n,localOriginalsRetained:true}));
}catch(error){
  console.error(JSON.stringify({message:'Media migration stopped safely Existing local files and all references were retained',migrated,errorType:error.constructor.name}));process.exitCode=1;
}finally{
  await runner.query("SELECT pg_advisory_unlock(hashtext('imagekit-migration'))").catch(()=>{});
  await runner.release().catch(()=>{});if(db.isInitialized)await db.destroy();
}
