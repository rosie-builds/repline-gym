'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomBytes}=require('node:crypto');
const day=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const localDay=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dateOk=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&day(s,0)===s;
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
const die=(code)=>{throw Error(code)};
function text(v,max,required=true){if(typeof v!=='string') v='';v=v.trim();if((!v&&required)||v.length>max)die('invalid');return v}
function num(v,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)die('invalid');return v}
function photo(v){if(!v)return '';if(typeof v!=='string'||v.length>1800000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))die('photoError');return v}
function money(v){const s=String(v??'').trim();if(!/^\d{1,7}(\.\d{1,2})?$/.test(s))die('amountError');const [a,b='']=s.split('.');const x=Number(a)*100+Number(b.padEnd(2,'0'));if(x<=0)die('amountError');return x}
const methods=['cash','card','transfer'];
const schema=`
CREATE TABLE IF NOT EXISTS trainers(id INTEGER PRIMARY KEY,name TEXT NOT NULL,name_ar TEXT NOT NULL DEFAULT '',focus TEXT NOT NULL,focus_ar TEXT NOT NULL DEFAULT '',schedule TEXT NOT NULL,schedule_ar TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '') STRICT;
CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,code TEXT UNIQUE NOT NULL,name TEXT NOT NULL,name_ar TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',photo TEXT NOT NULL DEFAULT '',trainer_id INTEGER REFERENCES trainers(id), joined TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS plans(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL,name_ar TEXT NOT NULL DEFAULT '',duration INTEGER NOT NULL CHECK(duration BETWEEN 1 AND 730),price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 999999999)) STRICT;
CREATE TABLE IF NOT EXISTS terms(id INTEGER PRIMARY KEY,member_id INTEGER NOT NULL REFERENCES members(id),plan_id INTEGER NOT NULL REFERENCES plans(id),starts TEXT NOT NULL,ends TEXT NOT NULL CHECK(ends>starts),price INTEGER NOT NULL CHECK(price>0),created TEXT NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS terms_member_dates ON terms(member_id,starts,ends);
CREATE TABLE IF NOT EXISTS freezes(id INTEGER PRIMARY KEY,term_id INTEGER NOT NULL REFERENCES terms(id),starts TEXT NOT NULL,until TEXT NOT NULL CHECK(until>starts),cut_short INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY,member_id INTEGER NOT NULL REFERENCES members(id),day TEXT NOT NULL,at TEXT NOT NULL,channel TEXT NOT NULL CHECK(channel IN ('desk','qr')),UNIQUE(member_id,day)) STRICT;
CREATE INDEX IF NOT EXISTS visits_day ON visits(day);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY AUTOINCREMENT,member_id INTEGER NOT NULL REFERENCES members(id),term_id INTEGER REFERENCES terms(id),amount INTEGER NOT NULL CHECK(amount>0),method TEXT NOT NULL CHECK(method IN ('cash','card','transfer')),note TEXT NOT NULL DEFAULT '',day TEXT NOT NULL,at TEXT NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS payments_day ON payments(day);
CREATE TABLE IF NOT EXISTS classes(id INTEGER PRIMARY KEY,title TEXT NOT NULL,title_ar TEXT NOT NULL DEFAULT '',trainer_id INTEGER NOT NULL REFERENCES trainers(id),day TEXT NOT NULL,time TEXT NOT NULL,capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 200)) STRICT;
CREATE TABLE IF NOT EXISTS bookings(class_id INTEGER NOT NULL REFERENCES classes(id),member_id INTEGER NOT NULL REFERENCES members(id),created TEXT NOT NULL,PRIMARY KEY(class_id,member_id)) STRICT;
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL) STRICT;`;
function create(path,{demo=false,clock=()=>new Date()}={}){
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 const version=db.prepare('PRAGMA user_version').get().user_version;if(version>1)throw Error('unsupportedDatabase');
 db.exec(schema);if(version===0)db.exec('PRAGMA user_version=1');
 const all=(q,...p)=>db.prepare(q).all(...p), get=(q,...p)=>db.prepare(q).get(...p), run=(q,...p)=>db.prepare(q).run(...p), insert=(q,...p)=>Number(run(q,...p).lastInsertRowid);
 const now=()=>clock(),today=()=>localDay(now()), stamp=()=>now().toISOString();
 function tx(f){db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
 function row(table,id){num(id,1,Number.MAX_SAFE_INTEGER);const x=get(`SELECT * FROM ${table} WHERE id=?`,id);if(!x)die('notFound');return x}
 const term=(id,dt)=>get('SELECT t.*,p.name plan,p.name_ar plan_ar FROM terms t JOIN plans p ON t.plan_id=p.id WHERE t.member_id=? AND t.starts<=? AND t.ends>? ORDER BY t.starts DESC LIMIT 1',id,dt,dt);
 const frozen=(id,dt)=>get('SELECT * FROM freezes WHERE term_id=? AND starts<=? AND until>?',id,dt,dt);
 const state=(id,dt)=>{const t=term(id,dt);return t?(frozen(t.id,dt)?'frozen':'active'):get('SELECT id FROM terms WHERE member_id=? AND starts>? LIMIT 1',id,dt)?'scheduled':get('SELECT id FROM terms WHERE member_id=? LIMIT 1',id)?'expired':'noPlan'};
 const pay=(m,t,amt,method,note,date=today())=>{if(!methods.includes(method))die('invalid');return insert('INSERT INTO payments(member_id,term_id,amount,method,note,day,at) VALUES(?,?,?,?,?,?,?)',m,t,amt,method,note,date,stamp())};
 const member=(d)=>{const values=[text(d.name,90),text(d.nameAr,90,false),text(d.phone,35,false),photo(d.photo),d.trainerId?row('trainers',d.trainerId).id:null];if(d.id){row('members',d.id);run('UPDATE members SET name=?,name_ar=?,phone=?,photo=?,trainer_id=? WHERE id=?',...values,d.id);return d.id}return insert('INSERT INTO members(code,name,name_ar,phone,photo,trainer_id,joined) VALUES(?,?,?,?,?,?,?)','RL-'+randomBytes(5).toString('hex').toUpperCase(),...values,today())};
 const actions={
  member,
  trainer(d){const values=[text(d.name,90),text(d.nameAr,90,false),text(d.focus,90),text(d.focusAr,90,false),text(d.schedule,140),text(d.scheduleAr,140,false),text(d.phone,35,false)];if(d.id){row('trainers',d.id);run('UPDATE trainers SET name=?,name_ar=?,focus=?,focus_ar=?,schedule=?,schedule_ar=?,phone=? WHERE id=?',...values,d.id);return d.id}return insert('INSERT INTO trainers(name,name_ar,focus,focus_ar,schedule,schedule_ar,phone) VALUES(?,?,?,?,?,?,?)',...values)},
  plan(d){return insert('INSERT INTO plans(name,name_ar,duration,price) VALUES(?,?,?,?)',text(d.name,70),text(d.nameAr,70,false),num(d.duration,1,730),money(d.amount))},
  sell(d){return tx(()=>{const m=row('members',d.memberId),p=row('plans',d.planId),last=get('SELECT MAX(ends) ends FROM terms WHERE member_id=?',m.id).ends,dt=today();const start=last&&last>dt?last:dt;const id=insert('INSERT INTO terms(member_id,plan_id,starts,ends,price,created) VALUES(?,?,?,?,?,?)',m.id,p.id,start,day(start,p.duration),p.price,stamp());const receiptId=pay(m.id,id,p.price,d.method,'subscription');return {id,receiptId}})},
  freeze(d){return tx(()=>{const dt=today(),m=row('members',d.memberId),t=term(m.id,dt),n=num(d.days,1,90);if(!t)die('needsActive');if(frozen(t.id,dt))die('alreadyFrozen');shiftFuture(m.id,t.id,t.ends,n);run('UPDATE terms SET ends=? WHERE id=?',day(t.ends,n),t.id);return insert('INSERT INTO freezes(term_id,starts,until) VALUES(?,?,?)',t.id,dt,day(dt,n))})},
  resume(d){return tx(()=>{const dt=today(),m=row('members',d.memberId),t=term(m.id,dt),f=t&&frozen(t.id,dt);if(!f)die('notFrozen');const n=days(dt,f.until);shiftFuture(m.id,t.id,t.ends,-n);run('UPDATE terms SET ends=? WHERE id=?',day(t.ends,-n),t.id);if(f.starts===dt)run('DELETE FROM freezes WHERE id=?',f.id);else run('UPDATE freezes SET until=?,cut_short=1 WHERE id=?',dt,f.id);return t.id})},
  checkin(d){return tx(()=>{const dt=today(),isQr=d.channel==='qr';const m=isQr?get('SELECT * FROM members WHERE code=?',text(d.code,80).toUpperCase()):row('members',d.memberId);if(!m)die('qrUnknown');if(get('SELECT 1 FROM visits WHERE day=? AND member_id=?',dt,m.id))die('alreadyIn');if(state(m.id,dt)!=='active')die('needsActive');return insert('INSERT INTO visits(member_id,day,at,channel) VALUES(?,?,?,?)',m.id,dt,stamp(),isQr?'qr':'desk')})},
  payment(d){return pay(row('members',d.memberId).id,null,money(d.amount),d.method,text(d.note,120))},
  class(d){if(!dateOk(d.date)||d.date<today()||typeof d.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))die('invalid');return insert('INSERT INTO classes(title,title_ar,trainer_id,day,time,capacity) VALUES(?,?,?,?,?,?)',text(d.title,80),text(d.titleAr,80,false),row('trainers',d.trainerId).id,d.date,d.time,num(d.capacity,1,200))},
  book(d){return tx(()=>{const m=row('members',d.memberId),c=row('classes',d.classId);if(c.day<today())die('classPast');if(state(m.id,c.day)!=='active')die('needsPlanClass');if(get('SELECT 1 FROM bookings WHERE class_id=? AND member_id=?',c.id,m.id))die('alreadyBooked');if(get('SELECT COUNT(*) n FROM bookings WHERE class_id=?',c.id).n>=c.capacity)die('classFull');run('INSERT INTO bookings VALUES(?,?,?)',c.id,m.id,stamp());return c.id})},
  unbook(d){row('classes',d.classId);row('members',d.memberId);run('DELETE FROM bookings WHERE class_id=? AND member_id=?',d.classId,d.memberId);return d.classId}
 };
 function shiftFuture(m,id,from,n){for(const k of all('SELECT * FROM terms WHERE member_id=? AND id<>? AND starts>=?',m,id,from))run('UPDATE terms SET starts=?,ends=? WHERE id=?',day(k.starts,n),day(k.ends,n),k.id)}
 function detail(id){const m=row('members',id),dt=today();const ts=all('SELECT t.*,p.name plan,p.name_ar plan_ar FROM terms t JOIN plans p ON p.id=t.plan_id WHERE t.member_id=? ORDER BY t.starts DESC',id);const t=term(id,dt);return {member:m,terms:ts,state:state(id,dt),current:t||null,freeze:t?frozen(t.id,dt)||null:null,payments:all('SELECT * FROM payments WHERE member_id=? ORDER BY id DESC',id)}}
 function visitHistory(dt){if(!dateOk(dt)||dt>today())die('invalid');return all('SELECT v.*,m.name,m.name_ar,m.code FROM visits v JOIN members m ON m.id=v.member_id WHERE v.day=? ORDER BY v.at DESC,v.id DESC',dt)}
 function snapshot(){const dt=today(),month=dt.slice(0,7)+'-01';const members=all('SELECT id,code,name,name_ar,phone,trainer_id,joined,photo<>\'\' has_photo FROM members ORDER BY id DESC').map(m=>{const t=term(m.id,dt);return {...m,state:state(m.id,dt),plan:t?.plan,plan_ar:t?.plan_ar,ends:t?.ends}});
  const expiry=members.filter(m=>m.state==='active'&&m.ends<=day(dt,7)&&!get('SELECT 1 FROM terms WHERE member_id=? AND starts=?',m.id,m.ends)).sort((a,b)=>a.ends.localeCompare(b.ends));
  const recent=visitHistory(dt);
  const attendance=Array.from({length:7},(_,i)=>{const d=day(dt,i-6);return {day:d,count:get('SELECT COUNT(*) n FROM visits WHERE day=?',d).n}});
  const trainers=all('SELECT tr.*,(SELECT COUNT(*) FROM members m WHERE m.trainer_id=tr.id) assigned FROM trainers tr ORDER BY tr.id');
  const classes=all('SELECT c.*,t.name trainer,t.name_ar trainer_ar,(SELECT COUNT(*) FROM bookings b WHERE b.class_id=c.id) booked FROM classes c JOIN trainers t ON t.id=c.trainer_id ORDER BY c.day,c.time');
  const payments=all('SELECT p.*,m.name,m.name_ar,m.code,pl.name plan,pl.name_ar plan_ar,t.starts,t.ends FROM payments p JOIN members m ON m.id=p.member_id LEFT JOIN terms t ON p.term_id=t.id LEFT JOIN plans pl ON t.plan_id=pl.id ORDER BY p.id DESC');
  return {demo,today:dt,members,expiry,attendance,visits:recent,trainers,classes,payments,plans:all('SELECT * FROM plans ORDER BY duration'),stats:{active:members.filter(m=>m.state==='active').length,expiring:expiry.length,monthly:get('SELECT COALESCE(SUM(amount),0) n FROM payments WHERE day BETWEEN ? AND ?',month,dt).n,checked:recent.length}};
 }
 function roster(id){row('classes',id);return all('SELECT m.id,m.name,m.name_ar,m.code FROM bookings b JOIN members m ON m.id=b.member_id WHERE b.class_id=? ORDER BY b.created',id)}
 function execute(action,payload){if(!Object.hasOwn(actions,action)||!payload||typeof payload!=='object'||Array.isArray(payload))die('invalid');try{return actions[action](payload)}catch(e){if(String(e.message).includes('UNIQUE constraint failed: plans.name'))die('duplicatePlan');throw e}}
 if(demo&&!get("SELECT value FROM meta WHERE key='seeded'"))tx(()=>seed({run,insert,today,pay,now}));
 return {snapshot,detail,roster,visitHistory,execute,close:()=>db.close()};
}
function seed({run,insert,today,pay,now}){
 const dt=today();
 const trainers=[['Omar Fahmy','عمر فهمي','Strength & conditioning','القوة واللياقة البدنية','Sun / Tue / Thu  17:00–21:00','الأحد / الثلاثاء / الخميس، من 17:00 إلى 21:00'],['Nour Adel','نور عادل','Mobility & recovery','المرونة والاستشفاء','Mon / Wed / Sat  09:00–13:00','الاثنين / الأربعاء / السبت، من 09:00 إلى 13:00'],['Youssef Amin','يوسف أمين','Boxing & HIIT','الملاكمة والتمارين المتقطعة','Sun / Tue / Fri  18:00–22:00','الأحد / الثلاثاء / الجمعة، من 18:00 إلى 22:00']];
 for(const t of trainers)run('INSERT INTO trainers(name,name_ar,focus,focus_ar,schedule,schedule_ar) VALUES(?,?,?,?,?,?)',...t);
 for(const p of [['Day Pass','دخول يوم واحد',1,12000],['Studio Flex','ستوديو فليكس',30,65000],['Performance','بيرفورمانس',90,175000]])run('INSERT INTO plans(name,name_ar,duration,price) VALUES(?,?,?,?)',...p);
 const people=[['Mariam Nasser','مريم ناصر'],['Karim Hassan','كريم حسن'],['Salma Farouk','سلمى فاروق'],['Ahmed Fathy','أحمد فتحي'],['Jana Samir','جنى سمير'],['Ziad Mostafa','زياد مصطفى'],['Malak Tarek','ملك طارق'],['Yassin Nabil','ياسين نبيل'],['Hana Khaled','هنا خالد'],['Adam Walid','آدم وليد'],['Laila Ashraf','ليلى أشرف'],['Amr Hany','عمرو هاني'],['Rana Essam','رنا عصام'],['Alaa Said','آلاء سعيد'],['Ali Magdy','علي مجدي'],['Aya Reda','آية رضا'],['Mostafa Wael','مصطفى وائل'],['Mona Hossam','منى حسام'],['Hassan Saleh','حسن صالح'],['Menna Ehab','منة إيهاب'],['Nadine Hesham','نادين هشام'],['Fady Sherif','فادي شريف'],['Doaa Samy','دعاء سامي'],['Amira Waleed','أميرة وليد'],['Heba Mahmoud','هبة محمود'],['Basma Adel','بسمة عادل'],['Hatem Salah','حاتم صلاح'],['Haitham Amin','هيثم أمين']];
 people.forEach(([en,ar],i)=>{const id=i+1,code='RL-DEMO'+String(id).padStart(3,'0');const end=i<4?i+2:i>=24?-(i-23):i+3;const pid=i%7===4?3:2,dur=pid===3?90:30,amt=pid===3?175000:65000;
  const start=day(dt,end-dur),first=day(start,-dur);run('INSERT INTO members(code,name,name_ar,trainer_id,joined) VALUES(?,?,?,?,?)',code,en,ar,i%3+1,first);insert('INSERT INTO terms(member_id,plan_id,starts,ends,price,created) VALUES(?,?,?,?,?,?)',id,pid,first,start,amt,first);const tid=insert('INSERT INTO terms(member_id,plan_id,starts,ends,price,created) VALUES(?,?,?,?,?,?)',id,pid,start,day(dt,end),amt,start);if(start<=dt)pay(id,tid,amt,methods[i%3],'subscription',start);
  for(let ago=0;ago<30;ago++){const d=day(dt,-ago);if(d<day(dt,end)&&((i*17+ago*11)%37)<[10,13,9,19,16,15,20][ago%7])run('INSERT INTO visits(member_id,day,at,channel) VALUES(?,?,?,?)',id,d,visitTime(d,ago,i,now()),i%3?'desk':'qr')}
 });
 const cls=[['Power Circuit','باور سيركت',1,0,'18:00',12],['Mobility Reset','تمارين المرونة',2,1,'09:30',10],['Boxing Fundamentals','أساسيات الملاكمة',3,1,'19:00',14],['Core Control','تمارين الكور',2,3,'11:00',8]];
 for(const [en,ar,tr,offset,time,capacity] of cls){const id=insert('INSERT INTO classes(title,title_ar,trainer_id,day,time,capacity) VALUES(?,?,?,?,?,?)',en,ar,tr,day(dt,offset),time,capacity);for(const m of [5,6,7])run('INSERT INTO bookings VALUES(?,?,?)',id,m,dt)}
 pay(5,null,9000,'cash','Locker rental',dt);
 run('INSERT INTO meta VALUES(?,?)','seeded','1');
}
function visitTime(d,ago,i,now){const end=ago?21*60:now.getHours()*60+now.getMinutes();const m=Math.max(0,end-18-(i*29)%(Math.max(45,end-7*60)));const [year,month,date]=d.split('-').map(Number);return new Date(year,month-1,date,Math.floor(m/60),m%60).toISOString()}
module.exports={create,day,localDay,days,money};
