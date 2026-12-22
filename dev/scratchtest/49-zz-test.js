(() => {
  Router.register('home', {tab:'home', render: () => UI.largeTitle('Home', 'Fri') + '<div class="card">home<button class="btn primary" id="go-a" data-act="nav:go" data-to="a">Go A</button></div>' + Chart.line([{x:1,y:50},{x:2,y:55},{x:3,y:53},{x:4,y:60}], {}) + Chart.bars([{l:'a',v:2},{l:'b',v:4,on:true}], {}) + Chart.heat({[D.today()]:2}, {weeks:20})});
  Router.register('a', {tab:'home', render: (p) => UI.hdr({title:'Page A', back:true}) + '<div class="card">A<button class="btn" id="go-b" data-act="nav:go" data-to="b">Go B</button></div>' + UI.row({icon:'dumbbell', title:'Row', sub:'sub', chev:true, act:'ui:noop'})});
  Router.register('b', {tab:'home', full:true, render: (p) => UI.hdr({title:'Page B', back:true}) + '<div class="card">B</div>'});
  Router.register('history', {tab:'history', render: () => UI.largeTitle('History') + UI.empty({icon:'history', title:'No workouts', text:'Start one', cta:{label:'Start', act:'ui:noop'}})});
})();
