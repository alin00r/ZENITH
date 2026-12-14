function box(type, ...parts) {
  const data = Buffer.concat(parts), header = Buffer.alloc(8);
  header.writeUInt32BE(data.length+8); header.write(type,4); return Buffer.concat([header,data]);
}
function mp4(seconds=2, codec='avc1') {
  const timing=Buffer.alloc(24);timing.writeUInt32BE(1000,12);timing.writeUInt32BE(seconds*1000,16);
  const handler=Buffer.alloc(12);handler.write('vide',8);
  const sample=Buffer.alloc(78);sample.writeUInt16BE(360,24);sample.writeUInt16BE(640,26);
  return Buffer.concat([box('ftyp',Buffer.from('isom\0\0\0\0isom')),box('moov',box('trak',box('mdia',box('hdlr',handler),box('mdhd',timing),box('minf',box('stbl',box('stsd',Buffer.alloc(8),box(codec,sample))))))),box('mdat',Buffer.from([1,2,3]))]);
}

module.exports={mp4};
