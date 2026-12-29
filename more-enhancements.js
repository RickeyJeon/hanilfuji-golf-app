(function(){
'use strict';
let deferredInstallPrompt=null;
const esc=v=>String(v??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));
const iosSafari=()=>{const ua=navigator.userAgent||'';const ios=/iPad|iPhone|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);return ios&&/Safari/.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)};
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||window.navigator.standalone===true;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;if(typeof currentPage!=='undefined'&&currentPage==='more')render('more')});
window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null});
function stableMemberId(uuid){
  // The existing UI expects numeric member IDs. Derive stable IDs for new DB members.
  let hash=2166136261;
  for(const char of String(uuid||'')){hash=Math.imul(hash^char.charCodeAt(0),16777619)>>>0}
  return 100000000+(hash%1900000000);
}
async function syncMemberDirectory(){
  if(typeof currentUser==='undefined'||!currentUser||typeof hfSupabase==='undefined')return;
  try{
    const{data,error}=await hfSupabase.from('member_score_directory').select('id,full_name,nickname,phone_e164,company_name,department_name,position_title,role,status');
    if(error||!Array.isArray(data))return;
    const byPhone=new Map(data.map(row=>[row.phone_e164,row]));
    for(const row of data){
      if(!row.phone_e164)continue;
      let m=members.find(existing=>existing.phone===row.phone_e164);
      if(!m){
        const id=stableMemberId(row.id);
        if(members.some(existing=>existing.id===id&&existing.phone!==row.phone_e164)){
          console.warn('[HANIL-FUJI] new member id collision; cannot import',row.id);continue;
        }
        m={id,name:row.full_name||'회원',phone:row.phone_e164,dept:row.department_name||'',position:row.position_title||'',
          nick:row.nickname||'',company:row.company_name||'',role:'USER',status:'ACTIVE'};
        members.push(m);
      }
      m.dbId=row.id;
      m.name=row.full_name||m.name;
      m.nick=row.nickname||'';
      m.company=row.company_name||m.company;
      m.dept=row.department_name||m.dept;
      m.position=row.position_title||m.position;
      m.status=row.status==='paused'?'PAUSED':row.status==='inactive'?'INACTIVE':'ACTIVE';
      m.role=row.role==='primary_admin'?'PRIMARY_ADMIN':row.role==='assistant_admin'?'ASSISTANT_ADMIN':'USER';
    }
    const mine=byPhone.get(currentUser.phone);
    if(mine){
      const local=members.find(m=>m.phone===currentUser.phone);
      if(local)currentUser.id=local.id;
      currentUser.dbId=mine.id;
      currentUser.name=mine.full_name||currentUser.name;
      currentUser.nick=mine.nickname||'';
      currentUser.company=mine.company_name||currentUser.company;
      currentUser.dept=mine.department_name||currentUser.dept;
      currentUser.position=mine.position_title||currentUser.position;
      currentUser.role=mine.role==='primary_admin'?'PRIMARY_ADMIN':mine.role==='assistant_admin'?'ASSISTANT_ADMIN':'USER';
    }
    window.members=members;
    if(typeof saveMembers==='function')saveMembers();
  }catch(e){console.warn('[HANIL-FUJI] member sync failed',e)}
}
async function loadNotificationSetting(){if(!currentUser?.dbId||typeof hfSupabase==='undefined')return;try{const{data,error}=await hfSupabase.from('member_settings').select('nickname,notify_event_updates').eq('member_id',currentUser.dbId).maybeSingle();if(error)return;currentUser.nick=data?.nickname||'';currentUser.notifyEventUpdates=data?.notify_event_updates!==false;const m=members.find(x=>x.phone===currentUser.phone);if(m)m.nick=currentUser.nick}catch(e){console.warn('[HANIL-FUJI] notification setting load failed',e)}}
window.saveNotificationSetting=async function(value){
  if(!currentUser?.dbId){alert('회원 정보 연결을 확인할 수 없습니다.');return}
  if(value){
    if(typeof window.hfRequestNotificationPermission!=='function'){alert('알림 기능을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');return}
    try{
      await window.hfRequestNotificationPermission();
      if(typeof window.hfRegisterPushSubscription==='function')await window.hfRegisterPushSubscription();
    }catch(e){alert(e?.message||e);return}
  }else if(typeof window.hfRemovePushSubscription==='function'){
    try{await window.hfRemovePushSubscription()}catch(e){console.warn('[HANIL-FUJI] push unsubscribe failed',e)}
  }
  const{error}=await hfSupabase.from('member_settings').upsert({member_id:currentUser.dbId,notify_event_updates:!!value},{onConflict:'member_id'});
  if(error){alert('알림 설정 저장에 실패했습니다.\\n'+error.message);return}
  currentUser.notifyEventUpdates=!!value;closeModal();render('more')
};
window.enableDeviceNotifications=async function(){
  if(!currentUser?.dbId){alert('회원 정보 연결을 확인할 수 없습니다.');return}
  try{
    if(typeof window.hfRequestNotificationPermission!=='function')throw new Error('알림 기능을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    await window.hfRequestNotificationPermission();
    if(typeof window.hfRegisterPushSubscription!=='function')throw new Error('기기 알림 연결 기능을 불러오지 못했습니다. 앱을 새로고침해 주세요.');
    await window.hfRegisterPushSubscription();
    const{error}=await hfSupabase.from('member_settings').upsert({member_id:currentUser.dbId,notify_event_updates:true},{onConflict:'member_id'});
    if(error)throw error;
    currentUser.notifyEventUpdates=true;
    closeModal();render('more');
    alert('이 휴대폰의 알림 연결이 완료되었습니다.');
  }catch(e){alert(e?.message||e)}
};
window.notificationSettings=function(){
  const on=currentUser?.notifyEventUpdates!==false;
  const permission=typeof Notification==='undefined'?'unsupported':Notification.permission;
  const permissionText=permission==='granted'?'브라우저 권한 허용됨':permission==='denied'?'브라우저에서 차단됨':'아직 이 휴대폰 권한이 허용되지 않음';
  const deviceAction=permission==='denied'
    ? '<p class="small" style="line-height:1.55;color:#b44">Chrome 사이트 설정에서 알림을 허용한 뒤 다시 시도해 주세요.</p>'
    : '<button class="btn primary full" onclick="enableDeviceNotifications()">📲 이 휴대폰 알림 연결</button>';
  openModal(`<h3>🔔 알림 설정</h3><p class="small" style="line-height:1.55">공지 · 일정 · 조편성 · 경기결과</p><div class="toggle-row" style="border-bottom:0"><div><strong>알림 받기</strong><div class="small">${on?'전체 알림 설정 ON':'알림을 받지 않습니다'}</div></div><button class="btn ${on?'primary':'ghost'}" onclick="saveNotificationSetting(${!on})">${on?'ON':'OFF'}</button></div><div class="small" style="margin:12px 0 8px">이 기기 상태: ${permissionText}</div>${on?deviceAction:''}`);
};
window.openPwaInstall=function(){let body='';if(standalone())body='<div class="pill">✓ 이미 앱으로 실행 중입니다.</div>';else if(deferredInstallPrompt)body='<p class="small">Android · Chrome에서 브라우저 대신 앱처럼 설치할 수 있습니다.</p><button class="btn primary full" onclick="installPwa()">📲 앱 설치</button>';else if(iosSafari())body='<p class="small" style="line-height:1.65"><b>iPhone · Safari</b><br>① Safari 하단 <b>공유</b> 버튼<br>② <b>홈 화면에 추가</b> 선택<br>③ 오른쪽 위 <b>추가</b> 선택</p>';else body='<p class="small">Chrome 메뉴에서 <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 선택해 주세요.</p>';openModal(`<h3>📲 홈 화면에 앱 설치</h3><p class="small">모바일에서는 브라우저 대신 앱처럼 실행할 수 있습니다.</p>${body}`)};
window.installPwa=async function(){if(!deferredInstallPrompt){openPwaInstall();return}const p=deferredInstallPrompt;deferredInstallPrompt=null;try{await p.prompt();await p.userChoice}catch(e){console.warn('[HANIL-FUJI] install prompt failed',e)}};
window.adminApprovalPage=function(){if(!currentUser||!['PRIMARY_ADMIN','ASSISTANT_ADMIN'].includes(currentUser.role)){alert('관리자 권한이 없습니다.');return}window.location.href='./admin-approvals.html'};
function addForgotPasswordLink(){const box=document.querySelector('.loginbox');if(!box||box.querySelector('[data-forgot-password]'))return;const link=document.createElement('button');link.type='button';link.dataset.forgotPassword='1';link.textContent='비밀번호를 잊으셨나요?';link.className='btn ghost full';link.style.marginTop='8px';link.onclick=()=>{if(typeof openModal==='function')openModal('<h3>비밀번호를 잊으셨나요?</h3><p class="small" style="line-height:1.65">비밀번호를 잊으신 경우 운영진에게 문의해 주세요.</p>');else alert('비밀번호를 잊으신 경우 운영진에게 문의해 주세요.')};box.appendChild(link)}
window.showForcedPasswordChange=function(){openModal(`<h3>새 비밀번호를 설정해주세요.</h3><p class="small" style="line-height:1.55">임시 비밀번호로 로그인했습니다. 새 비밀번호를 설정한 후 HOME으로 이동할 수 있습니다.</p><div class="inputgroup"><label>새 비밀번호</label><input id="forcedPw1" type="password" autocomplete="new-password" minlength="8"></div><div class="inputgroup"><label>새 비밀번호 확인</label><input id="forcedPw2" type="password" autocomplete="new-password" minlength="8"></div><div id="forcedPwMsg" class="small" style="margin:8px 0"></div><button class="btn primary full" id="forcedPwBtn">비밀번호 변경</button>`);const b=document.getElementById('forcedPwBtn');b.onclick=async()=>{const p1=document.getElementById('forcedPw1')?.value||'',p2=document.getElementById('forcedPw2')?.value||'',msg=document.getElementById('forcedPwMsg');if(p1.length<8){msg.textContent='비밀번호는 8자 이상 입력해 주세요.';return}if(p1!==p2){msg.textContent='새 비밀번호가 일치하지 않습니다.';return}b.disabled=true;msg.textContent='비밀번호를 변경하는 중입니다.';try{const{error}=await hfSupabase.auth.updateUser({password:p1});if(error)throw error;if(!currentUser?.dbId)throw new Error('회원 정보를 확인할 수 없습니다.');const{error:dbError}=await hfSupabase.from('club_members').update({must_change_password:false,updated_at:new Date().toISOString()}).eq('id',currentUser.dbId).eq('auth_user_id',(await hfSupabase.auth.getUser()).data.user?.id);if(dbError)throw dbError;currentUser.mustChangePassword=false;closeModal();render('home');}catch(e){msg.textContent=`비밀번호 변경에 실패했습니다: ${e?.message||e}`;b.disabled=false}}};
async function checkForcedPasswordChange(){if(!currentUser?.dbId)return false;try{const{data,error}=await hfSupabase.from('club_members').select('must_change_password,auth_user_id').eq('id',currentUser.dbId).maybeSingle();if(error||!data)return false;currentUser.mustChangePassword=!!data.must_change_password;if(data.must_change_password){setTimeout(showForcedPasswordChange,50);return true}}catch(e){console.warn('[HANIL-FUJI] password flag check failed',e)}return false}
window.issueTemporaryPassword=async function(memberId){if(!currentUser||!['PRIMARY_ADMIN','ASSISTANT_ADMIN'].includes(currentUser.role)){alert('관리자 권한이 없습니다.');return}if(!memberId){alert('회원 정보를 확인할 수 없습니다.');return}if(!confirm('이 회원의 Auth 비밀번호를 임시 비밀번호로 변경하시겠습니까?'))return;try{const{data:{session}}=await hfSupabase.auth.getSession();if(!session)throw new Error('관리자 로그인 세션이 없습니다.');const res=await fetch('https://nruqzbxiioxvomjlxfon.supabase.co/functions/v1/issue-temp-password',{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,apikey:'sb_publishable_gTo4Zc7LBhFX1F0wAQyeKg_Yr6U24An','Content-Type':'application/json'},body:JSON.stringify({member_id:memberId})});const result=await res.json().catch(()=>({}));if(!res.ok||!result.ok)throw new Error(result.error||`HTTP ${res.status}`);openModal(`<h3>임시 비밀번호 발급 완료</h3><p style="line-height:1.6"><strong>${esc(result.full_name)}님의 임시 비밀번호가 발급되었습니다.</strong></p><div style="font-size:28px;font-weight:900;letter-spacing:3px;text-align:center;padding:18px 10px;background:var(--green3);border-radius:14px;margin:14px 0">${esc(result.temp_password)}</div><p class="small" style="line-height:1.65">회원에게 전달해 주세요.<br><b>이 비밀번호는 다시 표시되지 않습니다.</b></p>`)}catch(e){alert(`임시 비밀번호 발급에 실패했습니다.\n${e?.message||e}`)}};
function enhanceMemberDetailSheet(){if(!currentUser||!['PRIMARY_ADMIN','ASSISTANT_ADMIN'].includes(currentUser.role))return;const sheet=document.querySelector('#sheet');if(!sheet||sheet.querySelector('[data-temp-password]')||!sheet.querySelector('#eName')||!sheet.querySelector('#ePhone'))return;const text=sheet.textContent||'';if(/승인관리|가입 신청/.test(text))return;const phone=(text.match(/01[0-9][\s-]?[0-9]{3,4}[\s-]?[0-9]{4}/)||[])[0]?.replace(/\D/g,'');let target=null;if(phone)target=members.find(m=>String(m.phone||'').replace(/\D/g,'')===phone);if(!target){const candidates=(typeof members!=='undefined'?members:[]).filter(m=>m?.dbId&&m?.name&&text.includes(m.name));if(candidates.length===1)target=candidates[0]}if(!target?.dbId)return;const btn=document.createElement('button');btn.className='btn secondary full';btn.dataset.tempPassword='1';btn.textContent='🔑 임시 비밀번호 발급';btn.onclick=()=>issueTemporaryPassword(target.dbId);sheet.appendChild(btn)}
const originalMorePage=morePage;morePage=function(){const u=currentUser;const notify=u?.notifyEventUpdates!==false;const admin=u&&['PRIMARY_ADMIN','ASSISTANT_ADMIN'].includes(u.role);return `<div class="section-title"><h2>MY PAGE</h2><span>${u.role==='PRIMARY_ADMIN'?'최고관리자':u.role==='ASSISTANT_ADMIN'?'보조관리자':'회원'}</span></div><div class="card"><div class="member-row"><div class="avatar">${esc(u.name?.[0]||'회')}</div><div class="who"><strong>${esc(nameOf(u))}${u.role!=='USER'?'<span class="admin-badge">ADMIN</span>':''}</strong><small>${esc(u.company)}<br>${esc(u.dept)} · ${esc(u.position)}</small></div></div></div><div class="card list-menu"><div class="item" onclick="profileSettings()"><span>⚙️</span><div><strong>개인설정</strong><div class="small">비밀번호 · 닉네임 변경</div></div><span class="chev">›</span></div><div class="item" onclick="notificationSettings()"><span>🔔</span><div><strong>알림 설정</strong><div class="small">공지 · 일정 · 조편성 · 경기결과 · ${notify?'ON':'OFF'}</div></div><span class="chev">›</span></div><div class="item" onclick="openPwaInstall()"><span>📲</span><div><strong>홈 화면에 앱 설치</strong><div class="small">모바일에서 앱처럼 실행</div></div><span class="chev">›</span></div><div class="item" onclick="go('record',document.querySelector('[data-page=record]'))"><span>📈</span><div><strong>개인기록</strong><div class="small">최근 5경기 · 실력비교 · 베스트</div></div><span class="chev">›</span></div><div class="item" onclick="membersView()"><span>👥</span><div><strong>MEMBERS</strong><div class="small">회원 기본정보</div></div><span class="chev">›</span></div><div class="item" onclick="myFeeDetails()"><span>💰</span><div><strong>MEMBERSHIP FEE</strong><div class="small">2026년 ${myFeeLabel()}</div></div><span class="chev">›</span></div>${admin?`<div class="item" onclick="adminMenu()"><span>🛠️</span><div><strong>ADMIN</strong><div class="small">회원·스코어·권한 관리</div></div><span class="chev">›</span></div>`:''}<div class="item" onclick="logout()"><span>↪</span><div><strong>로그아웃</strong></div><span class="chev">›</span></div></div>`};
const originalAdminMenu=adminMenu;adminMenu=function(){if(!currentUser||!['PRIMARY_ADMIN','ASSISTANT_ADMIN'].includes(currentUser.role)){alert('관리자 권한이 없습니다.');return}originalAdminMenu();setTimeout(()=>{const list=document.querySelector('#sheet .list-menu');if(list&&!list.querySelector('[data-approval-menu]')){const item=document.createElement('div');item.className='item';item.dataset.approvalMenu='1';item.innerHTML='<span>📝</span><div><strong>승인관리</strong><div class="small">가입 신청 승인 / 반려</div></div><span class="chev">›</span>';item.onclick=adminApprovalPage;list.insertBefore(item,list.firstChild)}},0)};
const originalEnterApp=enterApp;enterApp=async function(){await originalEnterApp();await syncMemberDirectory();await loadNotificationSetting();render(currentPage)};
window.addEventListener('load',async()=>{document.querySelectorAll('a[href="./admin-approvals.html"]').forEach(a=>a.remove());addForgotPasswordLink();if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(e=>console.warn('[HANIL-FUJI] SW registration failed',e));try{const{data:{session}}=await hfSupabase.auth.getSession();if(!session&&typeof currentUser!=='undefined'&&currentUser){/* Do not clear currentUser during the initial Auth/session hydration. Supabase may restore the persisted session asynchronously after a page refresh. */setTimeout(async()=>{const{data:{session:restored}}=await hfSupabase.auth.getSession();if(!restored)console.warn('[HANIL-FUJI] no restored auth session after refresh');},1200)}}catch(e){console.warn('[HANIL-FUJI] auth guard failed',e)}await syncMemberDirectory();await loadNotificationSetting();if(typeof currentPage!=='undefined'&&currentPage==='more')render('more');enhanceMemberDetailSheet()});
const observer=new MutationObserver(()=>{addForgotPasswordLink();enhanceMemberDetailSheet()});observer.observe(document.body,{childList:true,subtree:true});
})();