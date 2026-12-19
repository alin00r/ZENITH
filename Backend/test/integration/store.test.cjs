const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes, randomUUID } = require('node:crypto');
const { resolve } = require('node:path');
const { mkdir } = require('node:fs/promises');
const net = require('node:net');
const { spawnSync, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { readdir } = require('node:fs/promises');
const sharp = require('sharp');

const secret = () => randomBytes(32).toString('hex');
async function freePort() {
  const server = net.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  await new Promise(r => server.close(r));
  return port;
}

test('real PostgreSQL store integration and HTTP smoke flows', { timeout: 180000 }, async t => {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const root = resolve('.test-data', randomUUID());
  await mkdir(root, { recursive: true });
  const dbPort = await freePort();
  const dbPassword = secret();
  const cluster = new EmbeddedPostgres({
    databaseDir: resolve(root, 'postgres'), user: 'zenith_test', password: dbPassword,
    port: dbPort, persistent: true, autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {}, onError: () => {},
  });
  // Graceful pg_ctl shutdown avoids orphaning PostgreSQL Windows I/O workers.
  let started = false;
  if (process.platform === 'win32') {
    const { pg_ctl } = await import('@embedded-postgres/windows-x64');
    cluster.stop = async () => {
      if (!started) return;
      await promisify(execFile)(pg_ctl, ['-D', resolve(root, 'postgres'), '-m', 'fast', '-w', 'stop'], { windowsHide: true, timeout: 15000 });
      started = false;
    };
  }
  let app, db;
  try {
    await cluster.initialise();
    await cluster.start();
    started = true;
    const database = `zenith_test_${randomUUID().replaceAll('-', '')}`;
    await cluster.createDatabase(database);
    Object.assign(process.env, {
      NODE_ENV: 'test', MEDIA_STORAGE: 'local',IMAGEKIT_PUBLIC_KEY: '',IMAGEKIT_PRIVATE_KEY: '',IMAGEKIT_URL_ENDPOINT: '',DB_HOST: '127.0.0.1', DB_PORT: String(dbPort), DB_USERNAME: 'zenith_test',
      DB_PASSWORD: dbPassword, DB_DATABASE: database, DB_SSL: 'false',
      FRONTEND_ORIGIN: 'http://localhost:4200', GUEST_TOKEN_SECRET: secret(),
      STORAGE_PATH: resolve(root, 'images'), UPLOAD_MAX_BYTES: '50000', UPLOAD_MAX_DIMENSION: '1000', UPLOAD_MAX_PIXELS: '1000000',
      ENABLED_PAYMENT_METHODS: 'CASH_ON_DELIVERY,VODAFONE_CASH,INSTAPAY',
      VODAFONE_RECIPIENT: '01000000000', VODAFONE_NAME: 'TEST ONLY recipient',
      INSTAPAY_RECIPIENT: 'test-only@instapay', INSTAPAY_NAME: 'TEST ONLY recipient',
      SMTP_USER: 'orders@example.test', SMTP_PASS: 'test only app password',
    });
    db = require('../../dist/database/data-source').default;
    await db.initialize();
    assert.equal((await db.runMigrations()).length, db.migrations.length);
    assert.equal((await db.runMigrations()).length, 0);
    const { passwordHash, hash } = require('../../dist/common/crypto');
    const adminId = randomUUID();
    const password = secret();
    await db.query('INSERT INTO admins(id,email,password_hash) VALUES($1,$2,$3)', [adminId, 'admin@example.test', await passwordHash(password)]);
    const { NestFactory } = require('@nestjs/core');
    const { AppModule } = require('../../dist/app.module');
    const { configureApp } = require('../../dist/setup-app');
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    configureApp(app, ['http://localhost:4200', 'http://localhost:4300']);
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api`;
    let adminToken;
    async function api(path, options = {}) {
      const headers = { ...(options.admin ? { Authorization: `Bearer ${adminToken}` } : {}), ...(options.guest ? { 'X-Guest-Token': options.guest } : {}), ...options.headers };
      if (options.body) headers['Content-Type'] = 'application/json';
      const response = await fetch(base + path, { method: options.method ?? 'GET', headers, redirect: options.redirect ?? 'follow', body: options.body ? JSON.stringify(options.body) : options.form });
      const contentType = response.headers.get('content-type') ?? '';
      const data = contentType.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
      return { status: response.status, data, headers: response.headers };
    }
    const post = (path, body, options = {}) => api(path, { method: 'POST', body, ...options });
    const patch = (path, body) => api(path, { method: 'PATCH', body, admin: true });
    const expectStatus = (response, status) => { assert.equal(response.status, status, JSON.stringify(response.data)); return response.data; };
    const { OrdersService } = require('../../dist/orders/orders.service');
    const { UploadsService } = require('../../dist/uploads/uploads.service');
    const orderService = app.get(OrdersService);
    // Capture order emails in memory; the integration run never contacts a real SMTP server.
    const { NotificationsService } = require('../../dist/notifications/notifications.service');
    const notifications = app.get(NotificationsService);
    const sentMail = [];
    let mailFails = false;
    notifications.setTransport({ sendMail: async message => { if (mailFails) throw new Error('SMTP down'); sentMail.push(message); } });

    await t.test('admin login, authorization, expiry, logout, health and OpenAPI', async () => {
      expectStatus(await api('/admin/orders'), 401);
      const bad = expectStatus(await post('/auth/login', { email: 'missing@example.test', password: 'wrong' }), 401);
      const wrong = expectStatus(await post('/auth/login', { email: 'admin@example.test', password: 'wrong' }), 401);
      assert.equal(bad.message, wrong.message);
      const login = expectStatus(await post('/auth/login', { email: ' ADMIN@EXAMPLE.TEST ', password }), 200);
      adminToken = login.accessToken;
      assert.equal(expectStatus(await api('/auth/me', { admin: true }), 200).email, 'admin@example.test');
      await db.query('UPDATE admin_sessions SET expires_at=now()-interval \'1 second\' WHERE token_hash=$1', [hash(adminToken)]);
      expectStatus(await api('/auth/me', { admin: true }), 401);
      adminToken = expectStatus(await post('/auth/login', { email: 'admin@example.test', password }), 200).accessToken;
      expectStatus(await post('/auth/logout', undefined, { admin: true }), 204);
      expectStatus(await api('/auth/me', { admin: true }), 401);
      // Reset only the isolated test rate bucket, to allow the rest of the smoke flow.
      await db.query('DELETE FROM rate_limits');
      adminToken = expectStatus(await post('/auth/login', { email: 'admin@example.test', password }), 200).accessToken;
      expectStatus(await api('/health'), 200);
      expectStatus(await api('/health/ready'), 200);
      const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
      const spec = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('test').setVersion('1').addBearerAuth().build());
      assert.ok(spec.paths['/api/orders'].post);
      assert.ok(spec.components.schemas.CheckoutDto);
      assert.ok(spec.components.schemas.GuestOrderResponseDto);
      assert.equal('guest_token_hash' in spec.components.schemas.GuestOrderResponseDto.properties, false);
    });

    let product, bottle, tester;
    async function createProduct(slug, bottlePrice = 65000, testerPrice = 9000, stock = 30) {
      const p = expectStatus(await post('/admin/products', { slug, name_en: 'Midnight Blue', name_ar: 'ميدنايت بلو', description_en: 'Editable perfume example', description_ar: 'عطر تجريبي', inspired_by_en: 'Bleu de Chanel', inspired_by_ar: 'بلو دو شانيل', audience: 'FOR_HIM', product_type: 'PERFUME', featured: true }, { admin: true }), 201);
      const variants = [];
      for (const [format, volume_ml, price] of [['FULL_BOTTLE', 55, bottlePrice], ['TESTER', 5, testerPrice]]) {
        const v = expectStatus(await post(`/admin/products/${p.id}/variants`, { format, volume_ml, price }, { admin: true }), 201);
        expectStatus(await post(`/admin/variants/${v.id}/stock`, { delta: stock, reason: 'Integration fixture initial stock' }, { admin: true }), 201);
        variants.push(v);
      }
      return [p, ...variants];
    }
    await t.test('independent variants, catalog filters, ordering, active visibility and shipping', async () => {
      [product, bottle, tester] = await createProduct('midnight-blue');
      await createProduct('golden-bloom', 80000, 12000);
      const duplicate = expectStatus(await post('/admin/products', {
        slug: 'midnight-blue', name_en: 'Duplicate draft', name_ar: 'منتج مكرر',
        description_en: 'Duplicate test', description_ar: 'اختبار تكرار',
        audience: 'FOR_HIM', product_type: 'PERFUME',
      }, { admin: true }), 409);
      assert.equal(duplicate.message, 'Product slug already exists');
      assert.equal(expectStatus(await patch(`/admin/products/${product.id}`, { slug: 'golden-bloom' }), 409).message, 'Product slug already exists');
      expectStatus(await patch(`/admin/products/${product.id}`, { slug: 'midnight-blue' }), 200);
      assert.equal(expectStatus(await api('/products?limit=100'), 200).total, 2);
      const match = expectStatus(await api('/products?volume_ml=55&max_price=10000'), 200);
      assert.equal(match.total, 0); // Cheap tester cannot satisfy the 55ml predicate.
      const asc = expectStatus(await api('/products?sort=price_asc&search=بلو'), 200);
      assert.equal(asc.items[0].from_price, 9000);
      assert.equal(asc.items[0].variants.find(v => v.format === 'FULL_BOTTLE').price, 65000);
      assert.equal('reserved_stock' in asc.items[0].variants[0], false);
      const desc = expectStatus(await api('/products?sort=price_desc'), 200);
      assert.equal(desc.items[0].from_price, 12000);
      expectStatus(await api('/products?limit=101'), 400);
      expectStatus(await post(`/admin/products/${product.id}/variants`, { sku: 'manual-code', format: 'TESTER', volume_ml: 5, price: 1 }, { admin: true }), 400);
      await db.query('UPDATE variants SET active=false WHERE product_id=$1', [product.id]);
      expectStatus(await api('/products/midnight-blue'), 404);
      await db.query('UPDATE variants SET active=true WHERE product_id=$1', [product.id]);
      expectStatus(await api('/admin/shipping', { method: 'PUT', admin: true, body: { code: 'CAI', name_en: 'Cairo test', name_ar: 'القاهرة تجريبي', fee: 6000, enabled: true } }), 200);
      const rates=expectStatus(await api('/shipping'),200);
      assert.equal(rates.length,27);
      assert.equal(rates.find(rate=>rate.code==='CAI').fee,6000);
      assert.equal(rates.find(rate=>rate.code==='GIZ').fee,7000);
      assert.ok(rates.filter(rate=>!['CAI','GIZ'].includes(rate.code)).every(rate=>rate.fee===8000));
      const alex=rates.find(rate=>rate.code==='ALX');
      expectStatus(await api('/admin/shipping',{method:'PUT',body:{...alex,fee:9000}}),401);
      expectStatus(await api('/admin/shipping',{method:'PUT',admin:true,body:{...alex,fee:9050}}),200);
      assert.equal(expectStatus(await api('/shipping'),200).find(rate=>rate.code==='ALX').fee,9050);
      expectStatus(await api('/admin/shipping',{method:'PUT',admin:true,body:{...alex,fee:9050,enabled:false}}),200);
      assert.ok(!expectStatus(await api('/shipping'),200).some(rate=>rate.code==='ALX'));
      const { EgyptShippingRates1796947500000 }=require('../../dist/database/migrations/1796947500000-EgyptShippingRates');
      await new EgyptShippingRates1796947500000().up({query:(sql,args)=>db.query(sql,args)});
      const preserved=expectStatus(await api('/admin/shipping',{admin:true}),200).find(rate=>rate.code==='ALX');
      assert.equal(preserved.fee,9050);assert.equal(preserved.enabled,false);
      assert.equal(expectStatus(await api('/admin/shipping',{admin:true}),200).find(rate=>rate.code==='CAI').name_en,'Cairo test');
      expectStatus(await api('/admin/shipping',{method:'PUT',admin:true,body:alex}),200);
      assert.deepEqual(expectStatus(await api('/payments/methods'), 200).methods, ['CASH_ON_DELIVERY','VODAFONE_CASH','INSTAPAY']);
    });
    await t.test('storefront promotion is public, editable by admins and can be disabled', async () => {
      const initial = expectStatus(await api('/announcement'), 200);
      assert.match(initial.announcement_ar, /شهر 12/);
      assert.match(initial.announcement_en, /December/);
      assert.doesNotMatch(initial.announcement_ar, /❤️|🔹|😍/u);
      assert.doesNotMatch(initial.announcement_en, /❤️|🔹|😍/u);
      assert.equal(initial.enabled, true);
      expectStatus(await api('/admin/announcement'), 401);
      expectStatus(await api('/admin/announcement', { method: 'PUT', body: initial }), 401);
      const changed = expectStatus(await api('/admin/announcement', {
        method: 'PUT',
        admin: true,
        body: {
          announcement_ar: 'عرض جديد لشهر 12',
          announcement_en: 'New December offer',
          enabled: false,
        },
      }), 200);
      assert.equal(changed.enabled, false);
      assert.equal(expectStatus(await api('/announcement'), 200).announcement_ar, 'عرض جديد لشهر 12');
      expectStatus(await api('/admin/announcement', {
        method: 'PUT',
        admin: true,
        body: { announcement_ar: ' ', announcement_en: 'Valid text', enabled: true },
      }), 400);
    });
    await t.test('variant SKUs generate automatically, stay unique across formats and survive edits', async () => {
      const path=`/admin/products/${product.id}/variants`;
      const body={volume_ml:30,format:'FULL_BOTTLE',price:30000,active:false};
      expectStatus(await post(path,body),401);
      const created=await Promise.all([post(path,body,{admin:true}),post(path,{...body,format:'TESTER'},{admin:true})]);
      const variants=created.map(result=>expectStatus(result,201));
      try {
        assert.notEqual(variants[0].sku,variants[1].sku);
        for(const variant of variants){
          assert.equal(variant.sku,`ZEN-${variant.format==='TESTER'?'T':'F'}30-${variant.id.replaceAll('-','')}`);
          assert.equal(variant.physical_stock,0);assert.equal(variant.reserved_stock,0);
          expectStatus(await patch(`/admin/variants/${variant.id}`,{volume_ml:31,price:31000}),200);
          const edited=expectStatus(await api(`/admin/products/${product.id}`,{admin:true}),200).variants.find(v=>v.id===variant.id);
          assert.equal(edited.sku,variant.sku);
          expectStatus(await patch(`/admin/variants/${variant.id}`,{sku:'manual-code'}),400);
        }
        for(const sku of [null,'','bad sku'])expectStatus(await post(path,{...body,volume_ml:32,sku},{admin:true}),400);
        expectStatus(await post(path,{...body,volume_ml:32,sku:bottle.sku},{admin:true}),400);
        assert.equal(expectStatus(await api(`/admin/products/${product.id}`,{admin:true}),200).variants.find(v=>v.id===bottle.id).sku,bottle.sku);
      } finally {await db.query('DELETE FROM variants WHERE id=ANY($1::uuid[])',[variants.map(v=>v.id)]);}
    });
    await t.test('permanent product deletion removes unused products and protects historical records', async () => {
      expectStatus(await api(`/admin/products/${product.id}/permanent`, { method: 'DELETE', admin: true }), 409);
      const removable = expectStatus(await post('/admin/products', {
        slug: 'permanent-delete-test', name_en: 'Temporary product', name_ar: 'منتج مؤقت',
        description_en: 'Temporary test product', description_ar: 'منتج للاختبار',
        audience: 'UNISEX', product_type: 'PERFUME',
      }, { admin: true }), 201);
      const variant = expectStatus(await post(`/admin/products/${removable.id}/variants`, {
        volume_ml: 30, format: 'FULL_BOTTLE', price: 25000,
      }, { admin: true }), 201);
      expectStatus(await api(`/admin/products/${removable.id}/permanent`, { method: 'DELETE', admin: true }), 204);
      assert.equal((await db.query('SELECT id FROM variants WHERE id=$1', [variant.id])).length, 0);
      expectStatus(await api(`/admin/products/${removable.id}`, { admin: true }), 404);
    });
    await t.test('admin scent notes are editable, ordered and reflected in public product details', async () => {
      const path = `/admin/products/${product.id}/notes`;
      const rose = { name_en: 'Rose', name_ar: 'الورد', display_order: 5 };
      expectStatus(await post(path, rose), 401);
      expectStatus(await post(path, { ...rose, display_order: 1.5 }, { admin: true }), 400);
      expectStatus(await post(path, { ...rose, name_en: '' }, { admin: true }), 400);
      const first = expectStatus(await post(path, rose, { admin: true }), 201);
      const second = expectStatus(await post(path, { name_en: 'Vanilla', name_ar: 'الفانيلا', display_order: 0 }, { admin: true }), 201);
      let details = expectStatus(await api('/products/midnight-blue'), 200);
      assert.deepEqual(details.scent_notes.map(n => n.id), [second.id, first.id]);
      expectStatus(await patch(`${path}/${first.id}`, { name_en: 'Turkish rose', name_ar: 'الورد التركي', display_order: 1 }), 200);
      details = expectStatus(await api('/products/midnight-blue'), 200);
      assert.equal(details.scent_notes[1].name_ar, 'الورد التركي');
      assert.equal(details.scent_notes[1].name_en, 'Turkish rose');
      assert.equal(details.scent_notes[1].display_order, 1);
      expectStatus(await api(`${path}/${first.id}`, { method: 'DELETE', admin: true }), 204);
      expectStatus(await api(`${path}/${second.id}`, { method: 'DELETE', admin: true }), 204);
      assert.equal(expectStatus(await api('/products/midnight-blue'), 200).scent_notes.length, 0);
    });
    const payload = (variant = bottle.id, payment_method = 'CASH_ON_DELIVERY') => ({ items: [{ variant_id: variant, quantity: 1 }], customer_name: 'Test Guest', phone: '+20 100 000 0000', governorate_code: 'cai', city: ' Nasr City ', address: '10 Example Street, test address', payment_method });
    const checkout = (body, key = secret(), replay = secret()) => post('/orders', body, { headers: { 'Idempotency-Key': key, 'X-Checkout-Secret': replay } });
    const status = (id, value, extra = {}) => patch(`/admin/orders/${id}/status`, { status: value, ...extra });
    const stock = async id => (await db.query('SELECT physical_stock,reserved_stock FROM variants WHERE id=$1', [id]))[0];
    let cod;
    await t.test('checkout totals, normalization, snapshots, guest isolation and idempotent concurrent replay', async () => {
      const key = secret(), replay = secret();
      const body = payload();
      body.items = [{ variant_id: bottle.id, quantity: 1 }, { variant_id: bottle.id, quantity: 1 }];
      const results = await Promise.all([checkout(body, key, replay), checkout(body, key, replay)]);
      cod = expectStatus(results[0], 201);
      assert.equal(expectStatus(results[1], 201).id, cod.id);
      assert.equal(results[1].data.guest_access_token, cod.guest_access_token);
      assert.equal(cod.subtotal, 130000);
      assert.equal(cod.total, 136000);
      assert.equal(cod.items.length, 1);
      assert.equal(cod.items[0].quantity, 2);
      assert.equal(cod.items[0].product.slug, product.slug);
      assert.ok(Array.isArray(cod.items[0].product.images));
      assert.equal(cod.phone, '01000000000');
      assert.equal(cod.city, 'Nasr City');
      assert.equal(expectStatus(await api('/admin/orders/'+cod.id,{admin:true}),200).city, 'Nasr City');
      expectStatus(await checkout({ ...payload(), city: ' ' }), 400);
      expectStatus(await checkout({ ...payload(), city: null }), 400);
      const recovered = expectStatus(await post('/orders/track', { reference: cod.reference.slice(4), phone: '+20 100 000 0000' }), 201);
      assert.equal(recovered.id, cod.id);
      assert.equal(expectStatus(await api(`/orders/${cod.reference}`, { guest: recovered.guest_access_token }), 200).id, cod.id);
      expectStatus(await post('/orders/track', { reference: cod.reference, phone: '01100000000' }), 404);
      expectStatus(await post('/orders/track', { reference: cod.reference, phone: 'invalid' }), 400);
      assert.match(cod.reference, /^ZEN-\d{6,16}$/);
      assert.equal(cod.guest_token_hash, undefined);
      assert.equal((await stock(bottle.id)).reserved_stock, 2);
      expectStatus(await checkout({ ...body, address: 'Different valid address' }, key, replay), 409);
      expectStatus(await checkout(body, key, secret()), 409);
      expectStatus(await checkout({ ...payload(), total: 1 }), 400);
      expectStatus(await checkout({ ...payload(), governorate_code: 'ZZ' }), 400);
      expectStatus(await api(`/orders/${cod.reference}`), 404);
      expectStatus(await api(`/orders/${cod.reference}`, { guest: secret() }), 404);
      expectStatus(await api(`/orders/${cod.reference}`, { guest: cod.guest_access_token }), 200);
      await patch(`/admin/products/${product.id}`, { name_en: 'Changed after purchase' });
      await patch(`/admin/variants/${bottle.id}`, { price: 70000 });
      await db.query('UPDATE shipping_rates SET fee=7000 WHERE code=\'CAI\'');
      const historical = expectStatus(await api(`/orders/${cod.reference}`, { guest: cod.guest_access_token }), 200);
      assert.equal(historical.items[0].name_en, 'Midnight Blue');
      assert.equal(historical.items[0].unit_price, 65000);
      assert.equal(historical.shipping_fee, 6000);
      assert.equal(historical.city, 'Nasr City');
      const legacy = payload(); delete legacy.city;
      assert.equal(Object.hasOwn(orderService.normalize(legacy),'city'),false);
      expectStatus(await post(`/admin/variants/${bottle.id}/stock`, { delta: -30, reason: 'Cannot invalidate reservations' }, { admin: true }), 409);
      await db.query('DELETE FROM rate_limits');
    });
    await t.test('order email recipients are admin-editable and each new order is emailed once', async () => {
      expectStatus(await api('/admin/notifications'), 401);
      expectStatus(await api('/admin/notifications/test', { method: 'POST' }), 401);
      const initial = expectStatus(await api('/admin/notifications', { admin: true }), 200);
      assert.deepEqual(initial.recipients, ['info.zenith.perfume@gmail.com']);
      assert.equal(initial.enabled, true);
      assert.equal(initial.configured, true);
      assert.equal(initial.sender, 'orders@example.test');
      expectStatus(await api('/admin/notifications', { method: 'PUT', admin: true, body: { recipients: ['not-an-email'], enabled: true } }), 400);
      expectStatus(await api('/admin/notifications', { method: 'PUT', admin: true, body: { recipients: Array.from({ length: 11 }, (_, i) => `o${i}@example.test`), enabled: true } }), 400);
      const saved = expectStatus(await api('/admin/notifications', { method: 'PUT', admin: true, body: { recipients: ['Owner@Example.test', 'owner@example.test', 'ops@example.test'], enabled: true } }), 200);
      assert.deepEqual(saved.recipients, ['owner@example.test', 'ops@example.test']);

      sentMail.length = 0;
      assert.deepEqual(expectStatus(await api('/admin/notifications/test', { method: 'POST', admin: true }), 200).sent_to, ['owner@example.test', 'ops@example.test']);
      assert.equal(sentMail.length, 1);
      assert.equal(sentMail[0].from, 'ZENITH Orders <orders@example.test>');

      const [, emailVariant] = await createProduct('email-musk', 15000, 3000);
      sentMail.length = 0;
      const key = secret(), replay = secret();
      const body = { ...payload(emailVariant.id), customer_name: 'Mail <b>Guest</b>\r\nBcc: x@example.test', notes: 'Ring twice' };
      const order = expectStatus(await checkout(body, key, replay), 201);
      expectStatus(await checkout(body, key, replay), 201);
      assert.equal(sentMail.length, 1, 'idempotent replay must not email again');
      const mail = sentMail[0];
      assert.deepEqual(mail.to, ['owner@example.test', 'ops@example.test']);
      const total = `EGP ${(order.total / 100).toFixed(2)}`;
      assert.ok(mail.subject.startsWith(`New order ${order.reference} · ${total} · `), mail.subject);
      assert.doesNotMatch(mail.subject, /[\r\n]/);
      assert.match(mail.html, /Mail &lt;b&gt;Guest&lt;\/b&gt;/);
      assert.doesNotMatch(mail.html, /<b>Guest<\/b>/);
      assert.ok(mail.text.includes('1 × ميدنايت بلو / Midnight Blue · 55 ml full_bottle = EGP 150.00'), mail.text);
      assert.match(mail.text, /Notes: Ring twice/);
      assert.ok(mail.text.includes(`Total: ${total}`), mail.text);
      assert.match(mail.text, /http:\/\/localhost:4200\/admin/);

      mailFails = true;
      expectStatus(await checkout(payload(emailVariant.id)), 201);
      mailFails = false;

      expectStatus(await api('/admin/notifications', { method: 'PUT', admin: true, body: { recipients: ['owner@example.test'], enabled: false } }), 200);
      sentMail.length = 0;
      expectStatus(await checkout(payload(emailVariant.id)), 201);
      assert.equal(sentMail.length, 0);
      expectStatus(await api('/admin/notifications', { method: 'PUT', admin: true, body: { recipients: [], enabled: true } }), 200);
      expectStatus(await api('/admin/notifications/test', { method: 'POST', admin: true }), 400);
      expectStatus(await api('/admin/notifications', { method: 'PUT', admin: true, body: { recipients: ['info.zenith.perfume@gmail.com'], enabled: true } }), 200);
    });
    await t.test('COD transitions, consume exactly once, full collection and remittance', async () => {
      expectStatus(await status(cod.id, 'SHIPPED'), 409);
      expectStatus(await status(cod.id, 'CONFIRMED'), 200);
      expectStatus(await status(cod.id, 'PREPARING'), 200);
      const before = await stock(bottle.id);
      const shipped = expectStatus(await status(cod.id, 'SHIPPED', { courier_name: 'Manual test courier', tracking_reference: 'TEST-1' }), 200);
      assert.equal(shipped.payment_status, 'UNPAID');
      expectStatus(await status(cod.id, 'SHIPPED'), 200);
      const after = await stock(bottle.id);
      assert.equal(after.physical_stock, before.physical_stock - 2);
      assert.equal(after.reserved_stock, before.reserved_stock - 2);
      expectStatus(await status(cod.id, 'CANCELLED', { reason: 'Too late to cancel' }), 409);
      const record = { amount: cod.total, reference: 'COD-1', occurred_at: new Date().toISOString(), note: 'Manually received by courier' };
      expectStatus(await post(`/admin/orders/${cod.id}/collection`, record, { admin: true }), 409);
      expectStatus(await status(cod.id, 'DELIVERED'), 200);
      expectStatus(await post(`/admin/orders/${cod.id}/remittance`, record, { admin: true }), 409);
      expectStatus(await post(`/admin/orders/${cod.id}/collection`, { ...record, amount: cod.total - 1 }, { admin: true }), 400);
      assert.equal(expectStatus(await post(`/admin/orders/${cod.id}/collection`, record, { admin: true }), 201).payment_status, 'COLLECTED');
      expectStatus(await post(`/admin/orders/${cod.id}/collection`, record, { admin: true }), 201);
      assert.equal(expectStatus(await post(`/admin/orders/${cod.id}/remittance`, { ...record, reference: 'REMIT-1' }, { admin: true }), 201).payment_status, 'SETTLED');
    });
    await t.test('final-unit concurrency, inactive variants and database constraints', async () => {
      const [, single] = await createProduct('last-unit', 10000, 1000, 1);
      const results = await Promise.all([checkout(payload(single.id)), checkout(payload(single.id))]);
      assert.deepEqual(results.map(r => r.status).sort(), [201,409]);
      const winner = results.find(r => r.status === 201).data;
      expectStatus(await status(winner.id, 'CANCELLED', { reason: 'Release final unit' }), 200);
      expectStatus(await status(winner.id, 'CANCELLED', { reason: 'Same cancellation' }), 200);
      assert.deepEqual(await stock(single.id), { physical_stock: 1, reserved_stock: 0 });
      await db.query('UPDATE variants SET active=false WHERE id=$1', [single.id]);
      expectStatus(await checkout(payload(single.id)), 409);
      await assert.rejects(db.query('UPDATE variants SET reserved_stock=physical_stock+1 WHERE id=$1', [single.id]), /check constraint/i);
      await assert.rejects(db.query('UPDATE variants SET price=0 WHERE id=$1', [single.id]), /check constraint/i);
      await db.query('DELETE FROM rate_limits');
    });

    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#abcdef' } }).png().toBuffer();
    async function upload(path, access, buffer = image, admin = false) {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'image/png' }), 'receipt.png');
      return api(path, { method: 'POST', form, guest: access, admin });
    }
    const review = (order, receipt, decision, reference) => post(`/admin/orders/${order.id}/payments/${receipt.id}/review`, { decision, ...(reference ? { transaction_reference: reference } : {}), reason: decision === 'REJECTED' ? 'Funds not found; submit corrected receipt' : 'Funds verified outside application' }, { admin: true });
    let transfer;
    await t.test('receipt authorization, review hold, rejection/resubmission, approval and full refund', async () => {
      transfer = expectStatus(await checkout(payload(tester.id, 'VODAFONE_CASH')), 201);
      const summaries = expectStatus(await post('/orders/by-phone', { phone: '+20 100 000 0000', limit: 1 }), 201);
      assert.equal(summaries.items.length, 1);
      assert.equal(summaries.has_more, true);
      const summary = summaries.items[0];
      assert.deepEqual(Object.keys(summary).sort(), ['created_at', 'items', 'reference_hint', 'status']);
      assert.equal(summary.reference_hint, transfer.reference.slice(-4));
      assert.equal(summary.items[0].name_en, transfer.items[0].name_en);
      assert.equal(summary.items[0].quantity, transfer.items[0].quantity);
      assert.ok(Array.isArray(summary.items[0].product.images));
      assert.deepEqual(Object.keys(summary.items[0]).sort(), ['name_ar', 'name_en', 'product', 'quantity', 'volume_ml']);
      const older = expectStatus(await post('/orders/by-phone', { phone: '01000000000', limit: 1, page: 2 }), 201);
      assert.equal(older.items.length, 1);
      assert.notEqual(older.items[0].created_at, summary.created_at);
      assert.deepEqual(expectStatus(await post('/orders/by-phone', { phone: '01100000000' }), 201).items, []);
      expectStatus(await post('/orders/by-phone', { phone: 'invalid' }), 400);
      expectStatus(await post('/orders/by-phone', { phone: '01000000000', page: 0 }), 400);
      assert.equal(transfer.items[0].unit_price, 9000);
      assert.equal(transfer.recipient.recipient, '01000000000');
      expectStatus(await upload(`/orders/${transfer.reference}/receipts`, cod.guest_access_token), 404);
      const receipt = expectStatus(await upload(`/orders/${transfer.reference}/receipts`, transfer.guest_access_token), 201);
      expectStatus(await api(`/uploads/public/${receipt.upload_id}`), 404);
      expectStatus(await api(`/orders/${cod.reference}/receipts/${receipt.upload_id}`, { guest: cod.guest_access_token }), 404);
      const privateImage = await api(`/orders/${transfer.reference}/receipts/${receipt.upload_id}`, { guest: transfer.guest_access_token });
      expectStatus(privateImage, 200);
      assert.equal(privateImage.headers.get('cache-control'), 'private, no-store');
      await db.query('UPDATE orders SET deadline=now()-interval \'1 hour\' WHERE id=$1', [transfer.id]);
      await orderService.expireDue();
      assert.equal((await orderService.guest(transfer.reference, transfer.guest_access_token)).status, 'PENDING_CONFIRMATION');
      expectStatus(await review(transfer, receipt, 'REJECTED'), 201);
      expectStatus(await upload(`/orders/${transfer.reference}/receipts`, transfer.guest_access_token), 409);
      // Advance the isolated submission fixture instead of sleeping through the rate window.
      await db.query('UPDATE payment_submissions SET created_at=now()-interval \'2 minutes\' WHERE order_id=$1', [transfer.id]);
      const second = expectStatus(await upload(`/orders/${transfer.reference}/receipts`, transfer.guest_access_token), 201);
      const approved = expectStatus(await review(transfer, second, 'APPROVED', ' Tx 123 '), 201);
      assert.equal(approved.status, 'CONFIRMED');
      assert.equal(approved.payment_status, 'APPROVED');
      expectStatus(await review(transfer, second, 'APPROVED', 'TX123'), 201);
      const [events] = await db.query("SELECT count(*)::int n FROM payment_events WHERE order_id=$1 AND kind='APPROVAL'", [transfer.id]);
      assert.equal(events.n, 1);
      await db.query('UPDATE orders SET deadline=now()-interval \'1 hour\' WHERE id=$1', [transfer.id]);
      await orderService.expireDue();
      assert.equal((await orderService.guest(transfer.reference, transfer.guest_access_token)).status, 'CONFIRMED');
      const cancelled = expectStatus(await status(transfer.id, 'CANCELLED', { reason: 'Customer requested cancellation' }), 200);
      assert.equal(cancelled.payment_status, 'REFUND_REQUIRED');
      expectStatus(await review(transfer, second, 'APPROVED', 'TX123'), 409);
      const refund = { amount: transfer.total, reference: 'MANUAL-REFUND-1', occurred_at: new Date().toISOString(), note: 'Operator completed full refund externally' };
      expectStatus(await post(`/admin/orders/${transfer.id}/refund`, { ...refund, amount: 1 }, { admin: true }), 400);
      assert.equal(expectStatus(await post(`/admin/orders/${transfer.id}/refund`, refund, { admin: true }), 201).payment_status, 'REFUNDED');
      expectStatus(await post(`/admin/orders/${transfer.id}/refund`, refund, { admin: true }), 201);
      expectStatus(await upload(`/orders/${transfer.reference}/receipts`, transfer.guest_access_token), 409);
    });
    await t.test('duplicate transfer reference, successful transfer fulfillment and review races', async () => {
      await db.query('DELETE FROM rate_limits');
      const another = expectStatus(await checkout(payload(tester.id, 'VODAFONE_CASH')), 201);
      const receipt = expectStatus(await upload(`/orders/${another.reference}/receipts`, another.guest_access_token), 201);
      expectStatus(await review(another, receipt, 'APPROVED', 't x 123'), 409);
      const [pending] = await db.query('SELECT state FROM payment_submissions WHERE id=$1', [receipt.id]);
      assert.equal(pending.state, 'PENDING');
      expectStatus(await review(another, receipt, 'APPROVED', 'UNIQUE-456'), 201);
      expectStatus(await status(another.id, 'PREPARING'), 200);
      expectStatus(await status(another.id, 'SHIPPED'), 200);
      expectStatus(await status(another.id, 'DELIVERED'), 200);
      const racing = expectStatus(await checkout(payload(tester.id, 'INSTAPAY')), 201);
      const racingReceipt = expectStatus(await upload(`/orders/${racing.reference}/receipts`, racing.guest_access_token), 201);
      const before = await stock(tester.id);
      await Promise.all([review(racing, racingReceipt, 'APPROVED', 'RACE-1'), status(racing.id, 'CANCELLED', { reason: 'Race cancellation' }), orderService.expireDue()]);
      const result = await orderService.guest(racing.reference, racing.guest_access_token);
      assert.equal(result.status, 'CANCELLED');
      assert.ok(['AWAITING_REVIEW','REFUND_REQUIRED'].includes(result.payment_status));
      assert.equal((await stock(tester.id)).reserved_stock, before.reserved_stock - 1);
      // COD cleanup racing with confirmation must preserve a confirmed reservation or expire once.
      const expiring = expectStatus(await checkout(payload(tester.id)), 201);
      await db.query('UPDATE orders SET deadline=now()-interval \'1 hour\' WHERE id=$1', [expiring.id]);
      await Promise.all([orderService.expireDue(), orderService.expireDue()]);
      assert.equal((await orderService.guest(expiring.reference, expiring.guest_access_token)).status, 'EXPIRED');
      expectStatus(await status(expiring.id, 'CONFIRMED'), 409);
    });
    await t.test('upload decoding, byte/dimension limits, public image management and cleanup', async () => {
      await db.query('DELETE FROM rate_limits');
      expectStatus(await upload('/admin/uploads', undefined, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), true), 400);
      expectStatus(await upload('/admin/uploads', undefined, Buffer.from('disguised non-image'), true), 400);
      expectStatus(await upload('/admin/uploads', undefined, Buffer.alloc(50001), true), 413);
      const wide = await sharp({ create: { width: 1001, height: 1, channels: 3, background: '#000000' } }).png().toBuffer();
      expectStatus(await upload('/admin/uploads', undefined, wide, true), 400);
      const publicImage = expectStatus(await upload('/admin/uploads', undefined, image, true), 201);
      assert.equal(publicImage.storage_key, undefined);
      const attached = expectStatus(await post(`/admin/products/${product.id}/images`, { upload_id: publicImage.id, display_order: 0 }, { admin: true }), 201);
      const picturedOrder = expectStatus(await api(`/orders/${cod.reference}`, { guest: cod.guest_access_token }), 200);
      assert.deepEqual(picturedOrder.items[0].product.images, [{ upload_id: publicImage.id }]);
      assert.equal(picturedOrder.items[0].unit_price, 65000);
      expectStatus(await post(`/admin/products/${product.id}/notes`, { name_en: 'Rose', name_ar: 'ورد', upload_id: publicImage.id, display_order: 0 }, { admin: true }), 201);
      await db.query('UPDATE uploads SET created_at=now()-interval \'72 hours\' WHERE id=$1', [publicImage.id]);
      await app.get(UploadsService).cleanup();
      expectStatus(await api(`/uploads/public/${publicImage.id}`), 200);
      const orphan = expectStatus(await upload('/admin/uploads', undefined, image, true), 201);
      await db.query('UPDATE uploads SET created_at=now()-interval \'72 hours\' WHERE id=$1', [orphan.id]);
      await app.get(UploadsService).cleanup();
      expectStatus(await api(`/uploads/public/${orphan.id}`), 404);
      expectStatus(await api(`/admin/products/${product.id}/images/${attached.id}`, { method: 'DELETE', admin: true }), 204);
      const withoutPhoto = expectStatus(await api(`/orders/${cod.reference}`, { guest: cod.guest_access_token }), 200);
      assert.deepEqual(withoutPhoto.items[0].product.images, []);
    });
    await t.test('customer reviews publish, order, edit and hide with image and video uploads', async () => {
      expectStatus(await api('/admin/reviews'),401);
      assert.deepEqual(expectStatus(await api('/reviews'),200),[]);
      const media = await (async buffer => {
        const form = new FormData();form.append('file',new Blob([buffer],{type:'image/png'}),'review.png');
        return expectStatus(await api('/admin/reviews/media',{method:'POST',admin:true,form}),201);
      })(image);
      const body = { customer_name: 'Customer example', text: 'An actual supplied review', upload_id: media.id, poster_upload_id: null, active: false, display_order: 2 };
      expectStatus(await post('/admin/reviews',body),401);
      const draft = expectStatus(await post('/admin/reviews',body,{admin:true}),201);
      assert.equal(expectStatus(await api('/reviews'),200).length,0);
      expectStatus(await api('/admin/reviews/'+draft.id,{method:'PUT',admin:true,body:{...body,active:true}}),200);
      const list = expectStatus(await api('/reviews'),200);
      assert.equal(list[0].media_type,'image'); assert.equal(list[0].customer_name,body.customer_name);
      const videoBytes = require('node:fs').readFileSync(resolve('test/fixtures/review-browser.mp4'));
      const form = new FormData();form.append('file',new Blob([videoBytes],{type:'video/mp4'}),'review.mp4');
      const video = expectStatus(await api('/admin/reviews/media',{method:'POST',admin:true,form}),201);
      expectStatus(await api('/uploads/public/'+video.id,{headers:{Range:'bytes=999999999-'}}),416);
      const streamed = expectStatus(await api('/uploads/public/'+video.id,{headers:{Range:'bytes=0-15'}}),206);
      assert.equal(streamed.length,16);
      assert.deepEqual(streamed,videoBytes.subarray(0,16));
      const videoBody = {...body,upload_id:video.id,poster_upload_id:media.id,active:true,display_order:0};
      expectStatus(await post('/admin/reviews',{...body,upload_id:randomUUID()},{admin:true}),400);
      const videoReview = expectStatus(await post('/admin/reviews',videoBody,{admin:true}),201);
      const published = expectStatus(await api('/reviews'),200);
      assert.equal(published[0].id,videoReview.id);assert.equal(published[0].media_type,'video');assert.ok(published[0].poster_url);
      expectStatus(await post(`/admin/products/${product.id}/images`,{upload_id:video.id,display_order:2},{admin:true}),400);
      expectStatus(await api('/admin/reviews/'+draft.id,{method:'PUT',admin:true,body:{...body,display_order:-1}}),400);
      const invalid = new FormData();invalid.append('file',new Blob([Buffer.from('not a video')],{type:'video/mp4'}),'fake.mp4');
      expectStatus(await api('/admin/reviews/media',{method:'POST',admin:true,form:invalid}),400);
      await db.query("UPDATE uploads SET created_at=now()-interval '72 hours' WHERE id=ANY($1::uuid[])",[[media.id,video.id]]);
      await app.get(UploadsService).cleanup();expectStatus(await api('/uploads/public/'+media.id),200);expectStatus(await api('/uploads/public/'+video.id),200);
      expectStatus(await api('/admin/reviews/'+videoReview.id,{method:'DELETE',admin:true}),204);
      expectStatus(await api('/admin/reviews/'+draft.id,{method:'PUT',admin:true,body:{...body,active:false}}),200);
      assert.equal(expectStatus(await api('/reviews'),200).length,0);
      expectStatus(await api('/admin/reviews/'+draft.id,{method:'DELETE',admin:true}),204);
    });
    await t.test('customer text reviews publish immediately, preserve stars and remain manageable', async () => {
      const body = {customer_name:'  Review Guest  ',text:'  A lovely fragrance and a smooth delivery experience  ',rating:4};
      expectStatus(await post('/reviews',{...body,rating:6}),400);
      expectStatus(await post('/reviews',{...body,active:true}),400);
      await db.query('DELETE FROM rate_limits');
      const created = expectStatus(await post('/reviews',body),201);
      assert.equal(created.rating,4);assert.equal(created.customer_name,'Review Guest');
      assert.equal(created.media_type,'text');assert.equal(created.media_url,null);assert.equal(created.active,true);
      const [published] = expectStatus(await api('/reviews'),200);
      assert.equal(published.id,created.id);assert.equal(published.rating,4);assert.equal(published.upload_id,null);
      const managed = expectStatus(await api('/admin/reviews',{admin:true}),200).find(r=>r.id===created.id);
      assert.ok(managed);assert.equal(managed.source,'CUSTOMER');assert.equal(managed.display_order,0);
      const edit = {customer_name:created.customer_name,text:created.text,upload_id:null,poster_upload_id:null,active:false,display_order:4};
      expectStatus(await api('/admin/reviews/'+created.id,{method:'PUT',admin:true,body:edit}),200);
      assert.equal(expectStatus(await api('/reviews'),200).length,0);
      const hidden = expectStatus(await api('/admin/reviews',{admin:true}),200).find(r=>r.id===created.id);
      assert.equal(hidden.active,false);assert.equal(hidden.display_order,4);
      expectStatus(await post('/reviews',{...body,text:'short'}),400);
      expectStatus(await post('/reviews',body),201);
      expectStatus(await post('/reviews',body),429);
      const customerReviews = expectStatus(await api('/admin/reviews',{admin:true}),200).filter(r=>r.source==='CUSTOMER');
      for (const r of customerReviews) expectStatus(await api('/admin/reviews/'+r.id,{method:'DELETE',admin:true}),204);
      await db.query('DELETE FROM rate_limits');
    });
    await t.test('cloud media keeps stable URLs, private receipt authorization, cleanup retries and failed-save compensation', async t => {
      const { ImageKitStorage } = require('../../dist/uploads/imagekit-storage');
      const remote = app.get(ImageKitStorage), uploadsService = app.get(UploadsService);
      const original = Object.fromEntries(['enabled','upload','remove','url','read'].map(key=>[key,remote[key]]));
      t.after(()=>Object.assign(remote,original));
      const objects = new Map();let removed=0;
      remote.enabled = () => true;
      remote.upload = async(data,key,mime,kind)=>{const fileId='test'+randomUUID().replaceAll('-','');objects.set(fileId,{data,key,kind});return{fileId};};
      remote.url = key => 'https://ik.imagekit.io/test-account/zenith/public/'+key;
      remote.read = async(key,kind)=>{const found=[...objects.values()].find(value=>value.key===key&&value.kind===kind);assert.ok(found);return found.data;};
      remote.remove = async id=>{removed++;objects.delete(id);};
      const publicImage = expectStatus(await upload('/admin/uploads',undefined,image,true),201);
      const redirect = await api('/uploads/public/'+publicImage.id,{redirect:'manual'});
      expectStatus(redirect,302);assert.ok(redirect.headers.get('location').startsWith('https://ik.imagekit.io/test-account/'));
      const [row]=await db.query('SELECT storage_key,imagekit_file_id FROM uploads WHERE id=$1',[publicImage.id]);
      assert.ok(row.imagekit_file_id);assert.ok(!(await readdir(process.env.STORAGE_PATH)).includes(row.storage_key));
      const transfer = expectStatus(await checkout(payload(tester.id,'VODAFONE_CASH')),201);
      const receipt = expectStatus(await upload(`/orders/${transfer.reference}/receipts`,transfer.guest_access_token),201);
      expectStatus(await api(`/uploads/public/${receipt.upload_id}`),404);
      expectStatus(await api(`/orders/${transfer.reference}/receipts/${receipt.upload_id}`,{guest:cod.guest_access_token}),404);
      const privateImage=expectStatus(await api(`/orders/${transfer.reference}/receipts/${receipt.upload_id}`,{guest:transfer.guest_access_token}),200);
      assert.ok(privateImage.length>0);
      const before=objects.size;
      await assert.rejects(uploadsService.save(image,async()=>{throw new Error('Uncommitted save');}));
      assert.equal(objects.size,before);assert.equal(removed,1);
      await db.query("UPDATE uploads SET created_at=now()-interval '72 hours' WHERE id=$1",[publicImage.id]);
      remote.remove=async()=>{throw new Error('Temporary remote outage');};
      await assert.rejects(uploadsService.cleanup());
      assert.equal((await db.query('SELECT id FROM uploads WHERE id=$1',[publicImage.id])).length,1);
      remote.remove=async id=>{objects.delete(id);};await uploadsService.cleanup();
      assert.equal((await db.query('SELECT id FROM uploads WHERE id=$1',[publicImage.id])).length,0);
      const files=await readdir(process.env.STORAGE_PATH);
      remote.upload=async()=>{throw new (require('@nestjs/common').ServiceUnavailableException)('Media storage unavailable');};
      expectStatus(await upload('/admin/uploads',undefined,image,true),503);
      assert.deepEqual(await readdir(process.env.STORAGE_PATH),files);
    });
    await t.test('login and checkout throttles are enforced across database-backed buckets', async () => {
      await db.query('DELETE FROM rate_limits');
      for (let i = 0; i < 5; i++) expectStatus(await post('/auth/login', { email: 'none@example.test', password: 'wrong' }), 401);
      expectStatus(await post('/auth/login', { email: 'none@example.test', password: 'wrong' }), 429);
      await db.query('DELETE FROM rate_limits');
      for (let i = 0; i < 10; i++) expectStatus(await checkout({ ...payload(), total: 1 }), 400);
      expectStatus(await checkout(payload()), 429);
      await db.query('DELETE FROM rate_limits');
    });
    await t.test('CLI admin/seed commands are idempotent and preserve existing business data', async () => {
      const run = command => {
        const result = spawnSync(process.execPath, ['dist/database/cli.js', command], {
          env: { ...process.env, ADMIN_EMAIL: ' INITIAL@EXAMPLE.TEST ', ADMIN_PASSWORD: secret() }, encoding: 'utf8', timeout: 20000,
        });
        assert.equal(result.status, 0, `${command}: ${result.stderr}`);
        return result;
      };
      assert.equal(run('admin').status, 0);
      const [initial] = await db.query("SELECT password_hash FROM admins WHERE email='initial@example.test'");
      assert.equal(run('admin').status, 0);
      assert.equal((await db.query("SELECT password_hash FROM admins WHERE email='initial@example.test'"))[0].password_hash, initial.password_hash);
      const before = (await db.query('SELECT name_en FROM products WHERE id=$1', [product.id]))[0].name_en;
      assert.equal(run('seed').status, 0);
      assert.equal(run('seed').status, 0);
      assert.equal((await db.query('SELECT name_en FROM products WHERE id=$1', [product.id]))[0].name_en, before);
      assert.equal((await db.query("SELECT fee FROM shipping_rates WHERE code='CAI'"))[0].fee, 7000);
      assert.equal((await db.query("SELECT count(*)::int n FROM shipping_rates WHERE code='GIZ'"))[0].n, 1);
    });
    await t.test('multiple-variant lock order, expiration races and failed upload compensation', async () => {
      const cart = payload();
      cart.items.push({ variant_id: tester.id, quantity: 1 });
      const pair = await Promise.all([checkout(cart), checkout({ ...cart, items: [...cart.items].reverse() })]);
      pair.forEach(r => expectStatus(r, 201));
      const before = await stock(tester.id);
      const first = pair[0].data;
      await Promise.all([status(first.id, 'CANCELLED', { reason: 'Concurrent release' }), status(first.id, 'CANCELLED', { reason: 'Repeated release' })]);
      assert.equal((await stock(tester.id)).reserved_stock, before.reserved_stock - 1);
      const second = pair[1].data;
      await db.query('UPDATE orders SET deadline=now()-interval \'1 hour\' WHERE id=$1', [second.id]);
      await Promise.all([status(second.id, 'CONFIRMED'), orderService.expireDue()]);
      const after = await orderService.guest(second.reference, second.guest_access_token);
      assert.ok(['CONFIRMED','EXPIRED'].includes(after.status));
      const files = await readdir(process.env.STORAGE_PATH);
      await assert.rejects(app.get(UploadsService).save(image, async () => { throw new Error('Simulated database failure'); }));
      assert.deepEqual(await readdir(process.env.STORAGE_PATH), files);
      expectStatus(await checkout(payload(randomUUID())), 400);
      await db.query('UPDATE products SET active=false WHERE id=$1', [product.id]);
      expectStatus(await checkout(payload()), 400);
    });
  } finally {
    if (app) await app.close();
    if (db?.isInitialized) await db.destroy();
    await cluster.stop();
  }
});
