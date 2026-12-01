import fs from 'node:fs';
import vm from 'node:vm';
const dir = new URL('./', import.meta.url);
function readData(file) {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL(file, dir), 'utf8'), context, {timeout: 1000});
  const exported = {};
  for (const chunk of context.TURBOPACK || []) {
    for (let i = 2; i < chunk.length; i += 2) {
      context.factory = chunk[i];
      context.capture = {s(values) { for (let j = 0; j < values.length; j += 3) exported[values[j]] = values[j + 2]; }};
      vm.runInContext('factory(capture)', context, {timeout: 1000});
    }
  }
  return exported;
}
const individual = readData('individual.js');
const alliance = readData('alliance.js');
console.log('Exports:', Object.entries(individual).map(([key,value])=>[key, Array.isArray(value) ? value.length : typeof value]));
const players = individual.kartz_2026_01_top500;
const alliances = alliance.kartz_alliance_2026_01;
if (!Array.isArray(players) || !Array.isArray(alliances)) throw new Error('Missing source arrays');
const data = {
  time: new Date().toLocaleString('sv-SE', {timeZone: 'Asia/Seoul'}).replace(' ', 'T'),
  playerRankList: players.map(row => ({rank: row.rank, uid: null, nation: null, gender: null,
    nickname: row.name, profile: null, round: row.stage, server: row.server, damage: row.damage})),
  allianceRankList: alliances.map(row => ({rank: row.rank, server: row.server, name: row.name,
    tag: row.tag, totem: null, score: row.points}))
};
for (const list of [data.playerRankList, data.allianceRankList]) {
  if (new Set(list.map(row=>row.rank)).size !== list.length) throw new Error('Duplicate ranks');
  if (list.some((row,index)=>row.rank !== index+1)) throw new Error('Non-consecutive ranks');
}
fs.writeFileSync(new URL('kartz-2026-01.json', dir), JSON.stringify(data));
fs.writeFileSync(new URL('README.txt', dir), [
  'Source: https://www.topwarfandom.com/rankings/kartz?month=2026-01#individual',
  `Individual rows: ${players.length}; Alliance rows: ${alliances.length}`,
  'Ranking period: 2026-01. time is the extraction timestamp in Asia/Seoul, not the event date.',
  'Not provided by source: player uid, nation, gender, profile; alliance totem. These are null.',
  'Mapping: name -> nickname, stage -> round, points -> score.',
  'damage is preserved verbatim, including Chinese clear-stage text if present.'
].join('\n'));
console.log(JSON.stringify({players:players.length,alliances:alliances.length,first: data.playerRankList[0],last:data.playerRankList.at(-1)}));

