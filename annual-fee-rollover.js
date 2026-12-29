(function(){
'use strict';
const nowYear=()=>Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()));
const admin=()=>!!window.currentUser&&['PRIMARY_ADMIN','ASSISTANT_ADMIN','primary_admin','assistant_admin'].includes(window.currentUser.role);
const db=()=>window.hfSupabase;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cacheKey=year=>'hf_fee_status_'+Number(year);
const label=code=>({UNPAID:'미납',HALF:'6개월납',PAID:'완납'})[code]||'미납';
const normalize=s=>String(s||'').toUpperCase();
let feeYear=nowYear();

function readCache(year){
  try{return JSON.parse(localStorage.getItem(cacheKey(year))||'{}')}catch(_e){return {}}
}
function writeCache(year,data){
  localStorage.setItem(cacheKey(year),JSON.stringify(data));
}
window.getFeeStatuses=function(year=nowYear()){return readCache(year)};
window.saveFeeStatuses=function(data,year=nowYear()){writeCache(year,data)};
window.feeStatusCode=function(memberId,year=nowYear()){return readCache(year)[String(memberId)]||'UNPAID'};
window.myFeeLabel=function(){return label(window.feeStatusCode(window.currentUser?.id))};

async function fetchMine(){
  if(!db()||!window.currentUser?.dbId)return;
  const year=nowYear();
  const {data,error}=await db().from('membership_fee_statuses').select('status').eq('member_id',window.currentUser.dbId).eq('fee_year',year).maybeSingle();
  if(error){console.warn('[FEE] annual fee load failed',error);return}
  // Historical 2026 fees were stored on devices; do not erase them when the SQL table has no rows.
  if(year===2026&&!data)return;
  const cache=readCache(year);
  cache[String(window.currentUser.id)]=normalize(data?.status||'unpaid');
  writeCache(year,cache);
  if(window.currentPage==='home'||window.currentPage==='more')window.render?.(window.currentPage);
}
window.hfLoadAnnualFee=fetchMine;

window.hfSelectFeeYear=function(value){feeYear=Number(value);window.feeAdmin()};

window.feeAdmin=async function(){
  if(!admin()){alert('관리자 권한이 없습니다.');return}
  if(!db()){alert('회원 서버 연결을 확인할 수 없습니다.');return}
  const year=feeYear,local=readCache(year);
  try{
    const [{data:memberRows,error:memberError},{data:feeRows,error:feeError}]=await Promise.all([
      db().from('member_score_directory').select('id,full_name,nickname,phone_e164,department_name,position_title,status').order('full_name',{ascending:true}),
      db().from('membership_fee_statuses').select('member_id,status').eq('fee_year',year)
    ]);
    if(memberError||feeError)throw memberError||feeError;
    const members=(memberRows||[]).filter(m=>m.status==='active'||m.status==='paused');
    const remote=new Map((feeRows||[]).map(f=>[String(f.member_id),normalize(f.status)]));
    const display=members.map(m=>{
      const legacy=(window.members||[]).find(x=>x.phone===m.phone_e164);
      const status=remote.get(String(m.id))||local[String(m.id)]||local[String(legacy?.id)]||'UNPAID';
      return {...m,legacyId:legacy?.id,status};
    });
    const counts={UNPAID:0,HALF:0,PAID:0};
    display.forEach(m=>counts[m.status]=(counts[m.status]||0)+1);
    const years=[...new Set([2026,nowYear(),feeYear])].sort((a,b)=>b-a);
    window.openModal('<h3>'+year+'년 회비 납부현황</h3>'+
      '<p class="small">연도별로 별도 저장합니다. 과거 연도 기록은 삭제되지 않습니다.</p>'+
      '<div class="inputgroup"><label>회비 연도</label><select class="select" onchange="hfSelectFeeYear(this.value)">'+years.map(y=>'<option value="'+y+'" '+(y===year?'selected':'')+'>'+y+'년</option>').join('')+'</select></div>'+
      '<div class="fee-summary"><div class="fee-chip"><b>'+counts.UNPAID+'</b><span>미납</span></div><div class="fee-chip"><b>'+counts.HALF+'</b><span>6개월납</span></div><div class="fee-chip"><b>'+counts.PAID+'</b><span>완납</span></div></div>'+
      '<div>'+display.map(m=>'<div class="fee-row"><div class="fee-person"><strong>'+esc(m.full_name)+(m.nickname?' ['+esc(m.nickname)+']':'')+'</strong><small>'+esc(m.department_name||'')+' · '+esc(m.position_title||'')+'</small></div><select class="select fee-select fee-status-select" data-member-id="'+esc(m.id)+'" data-legacy-id="'+esc(m.legacyId||'')+'">'+[['UNPAID','미납'],['HALF','6개월납'],['PAID','완납']].map(pair=>'<option value="'+pair[0]+'" '+(m.status===pair[0]?'selected':'')+'>'+pair[1]+'</option>').join('')+'</select></div>').join('')+'</div>'+
      '<button class="btn primary full" style="margin-top:14px" onclick="saveFeeAdmin()">회비 현황 저장</button>');
  }catch(error){alert('연도별 회비 조회 실패: '+(error?.message||error))}
};

window.saveFeeAdmin=async function(){
  if(!admin()||!window.currentUser?.dbId)return;
  const selects=[...document.querySelectorAll('.fee-status-select')];
  if(!selects.length){alert('저장할 회원정보가 없습니다.');return}
  const year=feeYear;
  const rows=selects.map(el=>({
    member_id:el.dataset.memberId,fee_year:year,
    status:String(el.value).toLowerCase(),
    updated_by_member_id:window.currentUser.dbId
  }));
  try{
    const {error}=await db().from('membership_fee_statuses').upsert(rows,{onConflict:'member_id,fee_year'});
    if(error)throw error;
    const cache=readCache(year);
    selects.forEach(el=>{cache[String(el.dataset.memberId)]=el.value;if(el.dataset.legacyId)cache[String(el.dataset.legacyId)]=el.value});
    writeCache(year,cache);
    alert(year+'년 회비 납부현황이 서버에 저장되었습니다.');
    await fetchMine();
    await window.feeAdmin();
  }catch(error){alert('회비 서버 저장 실패: '+(error?.message||error))}
};

window.myFeeDetails=function(){
  if(!window.currentUser)return;
  window.openModal('<h3>'+nowYear()+' MEMBERSHIP FEE</h3><div class="card" style="box-shadow:none"><div class="small">현재 납부 상태</div><div style="font-size:27px;font-weight:900;margin-top:6px;color:var(--green2)">'+window.myFeeLabel()+'</div><div class="small" style="margin-top:7px">관리자가 확인한 '+nowYear()+'년 회비 상태입니다.</div></div>');
};
const oldHome=window.homePage;
if(typeof oldHome==='function')window.homePage=function(){return oldHome.apply(this,arguments).replace('2026 연회비',nowYear()+' 연회비')};
const oldMore=window.morePage;
if(typeof oldMore==='function')window.morePage=function(){return oldMore.apply(this,arguments).replace(/2026년 (미납|6개월납|완납)/g,nowYear()+'년 $1')};
const oldEnter=window.enterApp;
if(typeof oldEnter==='function')window.enterApp=async function(){
  const result=await oldEnter.apply(this,arguments);
  await fetchMine();
  return result;
};
window.addEventListener('load',()=>{if(window.currentUser?.dbId)fetchMine()});
})();