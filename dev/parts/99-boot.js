/* =====================================================================
   BOOT
   ===================================================================== */
(function boot(){
  try{
    Ex.init();
    const migrated = Store.load();
    Theme.init();
    App.tabIcons();
    Kbd.init();
    let root = 'home';
    if(!S.profile.onboarded && !S.sessions.length && Router.defs.onboarding) root = 'onboarding';
    Router.init(root);
    Router.render('fade');
    Tick.on(() => App.updateChrome());
    document.body.classList.remove('booting');
    /* preview: note what this log and the app's log have in common right now (see Store._baseSync); not in the way of the first paint */
    if(CHANNEL === 'preview') setTimeout(() => { try{ Store._baseSync(); }catch(e){ logError(e, 'boot.base'); } }, 900);
    if(migrated && migrated.sessions){
      setTimeout(() => UI.toast((CHANNEL === 'preview' ? 'Copied ' : 'Imported ') + plural(migrated.sessions, 'workout') + ' from your previous Gym Log', {type:'ok', ms:4500}), 600);
    }
    if(typeof App.afterBoot === 'function'){ try{ App.afterBoot(); }catch(e){ logError(e, 'afterBoot'); } }
    (App._afterBoot || []).forEach(fn => { try{ fn(); }catch(e){ logError(e, 'afterBoot'); } });
  }catch(e){
    logError(e, 'boot');
    document.getElementById('view').innerHTML = '<div style="padding:60px 20px;text-align:center"><h2>Gym Log could not start</h2><p style="color:#999;margin:12px 0 20px">Your data is still saved on this device.</p><button onclick="location.reload()" style="padding:12px 20px;border-radius:12px;border:0;background:#ff5a36;color:#fff;font-weight:700">Try again</button><pre style="text-align:left;white-space:pre-wrap;font-size:11px;color:#888;margin-top:20px">' + String(e && e.stack || e).replace(/</g, '&lt;') + '</pre></div>';
  }
})();
