(function(){
  'use strict';
  function isAccountAdmin(){
    const user=typeof currentUser==='undefined'?null:currentUser;
    return !!user&&['PRIMARY_ADMIN','ASSISTANT_ADMIN'].includes(user.role);
  }
  function install(){
    if(typeof morePage!=='function'||typeof adminMenu!=='function'||typeof window.openAdminMembers!=='function')return false;
    if(window.hfAccountMenuRestored)return true;
    window.hfAccountMenuRestored=true;

    // The final more-enhancements.js load overwrote the older admin-members menu patch.
    // Restore its entry after all enhancement scripts have been loaded.
    const oldMore=morePage;
    morePage=function(){
      let html=oldMore.apply(this,arguments);
      if(!isAccountAdmin())return html;
      html=html.replace('onclick="membersView()"','onclick="openAdminMembers()"');
      html=html.replace('<strong>MEMBERS</strong><div class="small">회원 기본정보</div>',
        '<strong>MEMBERS</strong><div class="small">회원 관리 · 임시 비밀번호 · 회원 삭제</div>');
      return html;
    };

    const oldAdminMenu=adminMenu;
    adminMenu=function(){
      const result=oldAdminMenu.apply(this,arguments);
      if(!isAccountAdmin())return result;
      const list=document.querySelector('#sheet .list-menu');
      if(!list||list.querySelector('[data-account-management]'))return result;
      const item=document.createElement('div');
      item.className='item';
      item.dataset.accountManagement='1';
      item.innerHTML='<span>🔑</span><div><strong>회원 계정 관리</strong><div class="small">임시 비밀번호 발급 · 신규 가입회원 포함</div></div><span class="chev">›</span>';
      item.onclick=function(){window.openAdminMembers()};
      list.insertBefore(item,list.firstChild);
      return result;
    };
    // Keep the legacy profile editor, but expose account management from its screen too.
    if(typeof adminMembers==='function'){
      const oldMembers=adminMembers;
      adminMembers=function(){
        const result=oldMembers.apply(this,arguments);
        if(!isAccountAdmin())return result;
        const sheet=document.querySelector('#sheet');
        const heading=sheet?.querySelector('h3');
        if(heading&&!sheet.querySelector('[data-account-entry]')){
          const button=document.createElement('button');
          button.type='button';
          button.className='btn secondary full';
          button.dataset.accountEntry='1';
          button.style.marginBottom='12px';
          button.textContent='🔑 회원 계정 관리 · 임시 비밀번호 발급';
          button.onclick=function(){window.openAdminMembers()};
          heading.insertAdjacentElement('afterend',button);
        }
        return result;
      };
    }
    return true;
  }
  if(!install())window.addEventListener('load',install,{once:true});
})();