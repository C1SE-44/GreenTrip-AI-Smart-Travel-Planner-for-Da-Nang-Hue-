import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { items, tripId } = JSON.parse(input);
const server = await createServer({root:fileURLToPath(new URL('../..', import.meta.url)),server:{middlewareMode:true},appType:'custom',logLevel:'silent'});
try {
  const { normalizePoi } = await server.ssrLoadModule('/src/data/pois.ts');
  const { sampleTripPayload } = await server.ssrLoadModule('/src/services/saveLandingSample.ts');
  const places = items.map(item => { const poi=normalizePoi(item,true); return {id:poi.id,name:poi.name,city:poi.city,poi,photos:[]}; });
  const draft={destination:'danang',days:1,places,plan:[{dayNumber:1,title:'Lịch đã chỉnh trước đăng nhập',stops:places.map((p,index)=>({placeId:p.id,timeSlot:index ? '11:30 – 12:30':'09:00 – 10:00'}))}]};
  process.stdout.write(JSON.stringify(sampleTripPayload(draft,tripId).itinerary));
} finally {await server.close();}
