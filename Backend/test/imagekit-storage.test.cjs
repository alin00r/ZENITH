const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConfigService } = require('@nestjs/config');
const { createHmac } = require('node:crypto');
const { ImageKitStorage } = require('../dist/uploads/imagekit-storage');
const { validateEnvironment } = require('../dist/config/environment');
const config = () => new ConfigService({ MEDIA_STORAGE:'imagekit',IMAGEKIT_PRIVATE_KEY:'private_test_key',IMAGEKIT_URL_ENDPOINT:'https://ik.imagekit.io/test-account/' });
const key = '11111111-1111-4111-8111-111111111111.webp';
test('public URLs stay on the configured endpoint and private signatures expire without exposing the key', () => {
  const storage = new ImageKitStorage(config());
  assert.equal(storage.url(key,'PUBLIC'),'https://ik.imagekit.io/test-account/zenith/public/'+key);
  const privateUrl = new URL(storage.url(key,'RECEIPT',60));
  const expires=Number(privateUrl.searchParams.get('ik-t'));
  assert.ok(expires>=Math.floor(Date.now()/1000)+59);
  assert.equal(privateUrl.searchParams.get('ik-s'),createHmac('sha1','private_test_key').update('zenith/receipts/'+key+expires).digest('hex'));
  assert.ok(!privateUrl.href.includes('private_test_key'));
  for(const invalid of ['../../receipt.webp','https://example.test/receipt.webp','bad.mp4']) assert.throws(()=>storage.url(invalid,'PUBLIC'));
});
test('uploads mark receipts private and recover a lost acknowledgement by the same exact filename', async t => {
  const original=global.fetch;const calls=[];
  t.after(()=>{global.fetch=original});
  let searches=0;
  global.fetch=async(url,options)=>{
    calls.push({url,options});
    if(options?.method==='POST') throw new Error('Response was lost');
    if(!searches++)return Response.json([]);
    return Response.json([{fileId:'remote123',filePath:'/zenith/receipts/'+key,isPrivateFile:true}]);
  };
  const result=await new ImageKitStorage(config()).upload(Buffer.from('image'),key,'image/webp','RECEIPT');
  assert.equal(result.fileId,'remote123');
  assert.equal(calls[0].options.body.get('isPrivateFile'),'true');
  assert.equal(calls[0].options.body.get('overwriteFile'),'false');
  assert.equal(calls[0].options.body.get('fileName'),key);
  assert.ok(calls[1].url.startsWith('https://api.imagekit.io/v1/files?'));
  assert.equal(searches,2);
});
test('unsafe or incorrectly public receipt metadata is rejected with a sanitized error',async t=>{
  const original=global.fetch;t.after(()=>{global.fetch=original});
  global.fetch=async()=>Response.json([{fileId:'remote123',filePath:'/zenith/receipts/'+key,isPrivateFile:false}]);
  await assert.rejects(new ImageKitStorage(config()).find(key,'RECEIPT'),error=>!error.message.includes('private_test_key')&&error.getStatus()===503);
});
test('cloud storage configuration requires keys and an HTTPS ImageKit endpoint',()=>{
  const base={DB_HOST:'localhost',DB_USERNAME:'test',DB_PASSWORD:'test',DB_DATABASE:'test',FRONTEND_ORIGIN:'http://localhost:4200',GUEST_TOKEN_SECRET:'a'.repeat(64),STORAGE_PATH:'./test-storage',MEDIA_STORAGE:'imagekit'};
  assert.throws(()=>validateEnvironment(base),/IMAGEKIT_PRIVATE_KEY/);
  assert.throws(()=>validateEnvironment({...base,IMAGEKIT_PRIVATE_KEY:'private_test_key',IMAGEKIT_URL_ENDPOINT:'http://localhost/internal'}),/IMAGEKIT_URL_ENDPOINT/);
  assert.equal(validateEnvironment({...base,IMAGEKIT_PRIVATE_KEY:'private_test_key',IMAGEKIT_URL_ENDPOINT:'https://ik.imagekit.io/test-account'}).MEDIA_STORAGE,'imagekit');
});
