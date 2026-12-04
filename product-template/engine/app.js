/* Product page engine v1 - renders window product JSON (#product) into the page.
   Strings in the JSON may contain trusted inline HTML (<b>, <a>, <br>, <small>, <span class="num">). */
(function(){
"use strict";
var P=JSON.parse(document.getElementById("product").textContent);
var A=P.assets||{};
var TONE={green:"g",gold:"",gray:"n",red:"r"};
var DOW=["일","월","화","수","목","금","토"];
var $=function(i){return document.getElementById(i)};
var esc=function(t){return String(t).replace(/&/g,"&amp;").replace(/"/g,"&quot;")};

/* ---------- helpers ---------- */
function badge(b){return b?'<span class="badge '+(TONE[b.tone]||"")+'">'+b.text+'</span>':""}
function head(s){return(s.eyebrow?'<div class="eyebrow">'+s.eyebrow+'</div>':"")+(s.title?'<h2>'+s.title+'</h2>':"")+(s.lead?'<p class="lead">'+s.lead+'</p>':"")}
function section(s,inner){
  var cls=s.tight?" sec--tight":s.band?" sec--band":s.bandTop?" sec--band-top":"";
  return '<section id="'+s.id+'"'+(cls?' class="'+cls.trim()+'"':"")+'><div class="wrap">'+inner+'</div></section>';
}
function cellHtml(c,tag,extra){
  var t=c,cls=extra||"";
  if(c&&typeof c==="object"){t=c.t;if(c.num)cls+=" num"}
  return '<'+tag+(cls.trim()?' class="'+cls.trim()+'"':"")+'>'+t+'</'+tag+'>';
}
function table(headRow,rows,o){
  o=o||{};var h='<table'+(o.cls?' class="'+o.cls+'"':"")+'>';
  if(headRow)h+='<tr>'+headRow.map(function(c,i){return cellHtml(c,"th",o.rightFrom!=null&&i>=o.rightFrom?"p tr":"")}).join("")+'</tr>';
  rows.forEach(function(r){h+='<tr>'+r.map(function(c,i){return cellHtml(c,"td",o.rightFrom!=null&&i>=o.rightFrom?"num tr":"")}).join("")+'</tr>'});
  return h+'</table>';
}

/* ---------- section renderers ---------- */
var R={};
R.why=function(s){
  return section(s,head(s)+'<div class="why">'+s.cards.map(function(c){return '<div class="card"><div class="ic">'+c.icon+'</div><h3>'+c.title+'</h3><p>'+c.text+'</p></div>'}).join("")+'</div>');
};
R.flights=function(s){
  var b='<div class="board"><h3>'+s.board+'</h3>'+s.legs.map(function(l){return '<div class="frow"><span class="fn num">'+l.no+'</span><span class="rt">'+l.route+'</span><span class="tm num">'+l.time+'</span></div>'}).join("")+'</div>';
  return section(s,head(s)+b+(s.note?'<p class="note">'+s.note+'</p>':""));
};
R.lineup=function(s){
  var cards=s.cards.map(function(c){
    return '<div class="card">'+badge(c.badge)+'<h3>'+c.title+'</h3><div class="price num">'+c.price+' <small>'+c.priceNote+'</small></div><ul>'+c.points.map(function(p){return '<li>'+p+'</li>'}).join("")+'</ul></div>';
  }).join("");
  var cmp=s.compare?'<div class="tablewrap">'+table(s.compare.head,s.compare.rows,{cls:"cmp"})+'</div>':"";
  return section(s,head(s)+'<div class="lineup">'+cards+'</div>'+cmp);
};
R.hotels=function(s){
  return section(s,head(s)+'<div class="hotels">'+s.cards.map(function(c){
    return '<div class="card"><img src="'+A[c.image]+'" alt="'+esc(c.alt||c.title)+'" loading="lazy"><div class="body">'+badge(c.badge)+'<h3>'+c.title+'</h3><dl class="kv">'+
      c.facts.map(function(f){return '<dt>'+f[0]+'</dt><dd'+(f[2]==="num"?' class="num"':"")+'>'+f[1]+'</dd>'}).join("")+'</dl></div></div>';
  }).join("")+'</div>');
};
R.facilities=function(s){
  return section(s,head(s)+'<div class="facgrid">'+s.cards.map(function(c){
    var src=(c.sources&&c.sources.length)?'<div class="src">출처: '+c.sources.map(function(x){return '<a href="'+x.u+'">'+x.t+'</a>'}).join(", ")+'</div>':"";
    return '<div class="card">'+badge(c.badge)+'<h3>'+c.title+'</h3><p>'+c.text+'</p>'+src+'</div>';
  }).join("")+'</div>'+(s.note?'<p class="note">'+s.note+'</p>':""));
};
R.sights=function(s){
  var g='<div class="sights">'+s.items.map(function(i){return '<div class="card"><b>'+i.title+'</b>'+i.text+'</div>'}).join("")+'</div>';
  var r="";
  if(s.reference){var f=s.reference;
    r='<div class="eyebrow eyebrow--sub">'+f.eyebrow+' '+(f.badge?'<span class="badge '+(TONE[f.badge.tone]||"")+' ml">'+f.badge.text+'</span>':"")+'</div><h2 class="h2--sm">'+f.title+'</h2><p class="lead">'+f.lead+'</p>'+
      '<div class="refblock"><img src="'+A[f.image]+'" alt="'+esc(f.alt||f.title)+'" loading="lazy"><div>'+f.blocks.map(function(b){return '<h4>'+b.h+'</h4><p>'+b.p+'</p>'}).join("")+'</div></div>';
  }
  return section(s,head(s)+g+r);
};
R.guide=function(s){
  var cards='<div class="info">'+s.cards.map(function(c){
    return '<div class="card"><h3>'+c.title+'</h3><ul>'+c.items.map(function(i){
      return typeof i==="string"?'<li>'+i+'</li>':'<li'+(i.cls?' class="'+i.cls+'"':"")+'>'+i.t+'</li>';
    }).join("")+'</ul></div>';
  }).join("")+'</div>';
  var faq=(s.faq&&s.faq.length)?'<h2 class="h2--sm mt-lg">'+(s.faqTitle||"자주 묻는 질문")+'</h2>'+s.faq.map(function(f){return '<details><summary>'+f.q+'</summary><p>'+f.a+'</p></details>'}).join(""):"";
  var c=P.company,ct=s.contact?'<div class="contact"><div>'+s.contact.label+'</div><b class="tel num">'+c.tel+'</b><div class="addr">'+c.name+' · '+c.address+'</div></div>':"";
  return section(s,head(s)+cards+faq+ct);
};
R.itinerary=function(s){
  var tabs='<div class="tabbar" role="tablist" id="itabs"></div><div id="ipanes"></div>';
  return section(s,head(s)+tabs);
};
R.fares=function(s){
  var D=s.data,H=D.hotels;
  var rules=s.legend?'<div class="rules">'+s.legend.map(function(l){return '<div class="card"><b>'+l.title+'</b>'+l.text+'</div>'}).join("")+'</div>':"";
  var chips='<div class="chips" role="group" aria-label="일정 필터">'+s.filters.map(function(f,i){return '<button class="btn btn--pill" data-f="'+f.key+'" aria-pressed="'+(i===0)+'">'+f.label+'</button>'}).join("")+'</div>';
  var th='<thead><tr><th>출발일</th><th>일정</th>'+H.map(function(h){return '<th class="p">'+h.short+'</th>'}).join("")+'</tr></thead>';
  var sur=s.surcharge?'<div class="card card--sub"><b class="ttl">'+s.surcharge.title+' '+badge(s.surcharge.badge)+'</b><p class="note note--tight">'+s.surcharge.note+'</p><div class="tablewrap tablewrap--sm">'+table(s.surcharge.head,s.surcharge.rows,{rightFrom:1})+'</div></div>':"";
  var C=s.calc;
  var seg=H.map(function(h,i){return '<button class="btn btn--option" data-h="'+h.id+'" aria-pressed="'+(i===0)+'">'+h.label+'<br><small>'+h.sub+'</small></button>'}).join("");
  var calc='<div class="card calc" id="calc"><h3>'+C.title+'</h3>'+
    '<div class="fld"><span class="lb">'+C.hotelLabel+'</span><div class="seg" id="hseg">'+seg+'</div></div>'+
    '<div class="fld"><label for="dsel">'+C.dateLabel+'</label><select id="dsel"></select></div>'+
    '<div class="fld"><span class="lb">'+C.paxLabel+'</span><div class="stepper"><button class="btn btn--icon" id="minus" aria-label="인원 줄이기">−</button><output id="pax" class="num">'+C.defaultPax+'</output><button class="btn btn--icon" id="plus" aria-label="인원 늘리기">+</button><span class="unit">명</span></div></div>'+
    '<div class="fld"><label for="air">'+C.airLabel+' <span class="hint">'+C.airHint+'</span></label><input id="air" type="number" inputmode="numeric" min="0" step="1000" placeholder="'+esc(C.airPlaceholder)+'"></div>'+
    '<div class="res"><div class="r"><span>1인 지상비</span><span class="num" id="r1">-</span></div><div class="r"><span id="rl2">지상비 합계</span><span class="num" id="r2">-</span></div><div class="r"><span>항공료 합계</span><span class="num" id="r3">별도</span></div><div class="r tot"><span>총 예상금액</span><span class="num" id="r4">-</span></div></div>'+
    '<div class="warn" id="warn"></div><button class="btn btn--primary" id="copy">견적 내용 복사하기</button><p class="note" id="cnote"></p></div>';
  return section(s,head(s)+rules+'<div class="fgrid"><div>'+chips+'<div class="tablewrap"><table class="ftable">'+th+'<tbody id="ftbody"></tbody></table></div><p class="note">'+s.tableNote+'</p>'+sur+'</div>'+calc+'</div>');
};

/* ---------- page shell ---------- */
function render(){
  var c=P.company,th=P.theme||{};
  if(th.hero){["--hero-1","--hero-2","--hero-3"].forEach(function(k,i){if(th.hero[i])document.documentElement.style.setProperty(k,th.hero[i])})}
  var nav=P.sections.filter(function(s){return s.nav}).map(function(s){return '<a href="#'+s.id+'">'+s.nav+'</a>'}).join("");
  var logo=c.logo&&A[c.logo]?'<img src="'+A[c.logo]+'" alt="'+esc(c.logoAlt||c.name)+'">':"";
  var hero=P.hero;
  var heroStats='<div class="stats">'+hero.stats.map(function(x){return '<div class="stat"><b'+(x.num?' class="num"':"")+'>'+x.value+'</b><span>'+x.label+'</span></div>'}).join("")+'</div><a class="btn btn--cta" href="'+hero.cta.href+'">'+hero.cta.text+'</a>';
  var heroCopy='<span class="tag">'+hero.tag+'</span><h1>'+hero.title+'</h1><p class="sub">'+hero.sub+'</p>';
  var heroHtml;
  if(hero.images&&hero.images.length){
    heroHtml='<div class="hero hero--photo"><div class="wrap"><div class="hero-copy">'+heroCopy+'</div><div class="hero-photos n'+Math.min(hero.images.length,3)+'">'+
      hero.images.slice(0,3).map(function(m){return '<img src="'+A[m.image]+'" alt="'+esc(m.alt||"")+'" decoding="async">'}).join("")+'</div><div class="hero-foot">'+heroStats+'</div></div></div>';
  }else{
    heroHtml='<div class="hero"><div class="wrap">'+heroCopy+heroStats+'</div></div>';
  }
  var body=P.sections.map(function(s){if(!R[s.type])throw new Error("unknown section type: "+s.type);return R[s.type](s)}).join("\n");
  var f=P.footer||{};
  $("app").innerHTML='<header class="topbar"><div class="brand">'+logo+'<span>'+c.name+'</span></div><nav class="topnav">'+nav+'</nav></header><main>'+heroHtml+body+'</main>'+
    '<footer><b>'+c.name+'</b><br>'+c.address+' · TEL '+c.tel+'<br><span class="note">'+(f.note||"")+'</span>'+(f.credits?'<br><span class="credits">'+f.credits+'</span>':"")+'</footer>';
}
render();

/* ---------- fares + calculator ---------- */
var F=(P.sections.filter(function(s){return s.type==="fares"})[0]||null);
if(F){
  var D=F.data,H=D.hotels,C=F.calc,TONES=D.tones||{};
  var rows=[];
  (function(){
    var p=D.period.start.split("-"),e=D.period.end.split("-");
    var d=new Date(Date.UTC(+p[0],+p[1]-1,+p[2])),end=Date.UTC(+e[0],+e[1]-1,+e[2]);
    while(d.getTime()<=end){
      var w=d.getUTCDay(),W=D.weekdays[w];
      if(W&&d.getTime()+W.nights*86400000<=end){
        var iso=d.toISOString().slice(0,10),ov=(D.specials||{})[iso]||(D.exceptions||{})[iso]||null;
        rows.push({id:iso,label:(d.getUTCMonth()+1)+"/"+d.getUTCDate()+"("+DOW[w]+")",n:W.nights,prices:(ov||W).prices,tone:ov?ov.tone:""});
      }
      d=new Date(d.getTime()+86400000);
    }
  })();
  var state={h:H[0].id,id:rows[0].id,pax:C.defaultPax,f:F.filters[0].key,summary:""};
  var won=function(m){return Math.round(m).toLocaleString("ko-KR")+"원"};
  var man=function(v){return v+"만원"};
  var hotelById=function(id){return H.filter(function(h){return h.id===id})[0]};
  var renderTable=function(){
    var h="";
    rows.forEach(function(r){
      if(state.f!=="all"&&String(r.n)!==state.f)return;
      var cls="pick"+(r.tone?" "+r.tone:"")+(r.id===state.id?" sel":"");
      var tag=r.tone&&TONES[r.tone]?' <span class="badge '+(TONE[TONES[r.tone].badgeTone]||"")+'">'+TONES[r.tone].badge+'</span>':"";
      h+='<tr class="'+cls+'" data-id="'+r.id+'"><td class="d">'+r.label+tag+'</td><td>'+r.n+'박'+(r.n+1)+'일</td>'+H.map(function(x){return '<td class="p num">'+man(r.prices[x.id])+'</td>'}).join("")+'</tr>';
    });
    $("ftbody").innerHTML=h;
  };
  var fillSelect=function(){
    var h="";
    rows.forEach(function(r){h+='<option value="'+r.id+'">'+r.label+' · '+r.n+'박'+(r.n+1)+'일'+(r.tone&&TONES[r.tone]?' · '+TONES[r.tone].badge:"")+'</option>'});
    $("dsel").innerHTML=h;$("dsel").value=state.id;
  };
  var calc=function(){
    var r=rows.filter(function(x){return x.id===state.id})[0];
    var unit=r.prices[state.h]*10000,pax=state.pax,air=parseInt($("air").value,10),ground=unit*pax;
    $("r1").textContent=won(unit);$("rl2").textContent="지상비 합계 ("+pax+"명)";$("r2").textContent=won(ground);
    if(air>0){$("r3").textContent=won(air*pax);$("r4").textContent=won(ground+air*pax);$("cnote").textContent=C.notes.withAir}
    else{$("r3").textContent="별도";$("r4").textContent=won(ground)+" + 항공료";$("cnote").textContent=C.notes.noAir}
    var w=$("warn"),msg="";
    for(var i=0;i<C.warns.length;i++){if(pax<C.warns[i].lt){msg=C.warns[i].text;break}}
    if(msg){w.classList.add("is-on");w.textContent=msg}else{w.classList.remove("is-on")}
    var tone=r.tone&&TONES[r.tone]?' ('+TONES[r.tone].badge+')':"";
    state.summary=C.summaryTitle+"\n호텔: "+hotelById(state.h).fullName+"\n출발일: "+r.label+" "+r.n+"박"+(r.n+1)+"일"+tone+"\n인원: "+pax+"명 ("+C.rooming+")\n1인 지상비: "+won(unit)+"\n지상비 합계: "+won(ground)+"\n"+(air>0?"항공료 합계: "+won(air*pax)+"\n총 예상금액: "+won(ground+air*pax):"총 예상금액: "+won(ground)+" + 항공료(별도)")+"\n"+C.summaryFooter;
    renderTable();
  };
  document.querySelectorAll(".btn--pill").forEach(function(b){b.onclick=function(){state.f=b.dataset.f;document.querySelectorAll(".btn--pill").forEach(function(x){x.setAttribute("aria-pressed",x===b)});renderTable()}});
  $("ftbody").onclick=function(e){var tr=e.target.closest("tr");if(!tr)return;state.id=tr.dataset.id;$("dsel").value=state.id;calc();if(window.innerWidth<980)$("calc").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth",block:"start"})};
  $("dsel").onchange=function(){state.id=this.value;calc()};
  document.querySelectorAll("#hseg button").forEach(function(b){b.onclick=function(){state.h=b.dataset.h;document.querySelectorAll("#hseg button").forEach(function(x){x.setAttribute("aria-pressed",x===b)});calc()}});
  $("minus").onclick=function(){state.pax=Math.max(1,state.pax-1);$("pax").textContent=state.pax;calc()};
  $("plus").onclick=function(){state.pax=Math.min(20,state.pax+1);$("pax").textContent=state.pax;calc()};
  $("air").oninput=calc;
  $("copy").onclick=function(){var b=this,t=b.textContent;function done(m){b.textContent=m;setTimeout(function(){b.textContent=t},1800)}
    try{navigator.clipboard.writeText(state.summary).then(function(){done("복사되었습니다 ✓")},function(){done("복사 실패 · 화면을 캡처해 주세요")})}catch(e){done("복사 실패 · 화면을 캡처해 주세요")}};
  fillSelect();calc();
}

/* ---------- itinerary tabs ---------- */
var I=(P.sections.filter(function(s){return s.type==="itinerary"})[0]||null);
if(I){
  var tabs=$("itabs"),panes=$("ipanes");
  I.plans.forEach(function(pl,i){
    var b=document.createElement("button");b.className="btn btn--tab";b.setAttribute("role","tab");b.setAttribute("aria-selected",i===0);b.textContent=pl.label;b.dataset.i=i;tabs.appendChild(b);
    var p=document.createElement("div");p.className="pane"+(i===0?" on":"");p.dataset.i=i;
    p.innerHTML=pl.days.map(function(d){
      return '<div class="day"><div class="meta"><b>'+d.title+'</b><small>'+d.meta+'</small></div><div class="main"><ul>'+
        d.items.map(function(x){return typeof x==="string"?'<li>'+x+'</li>':'<li class="is-golf">■ '+x.t+'</li>'}).join("")+'</ul>'+(d.tip?'<div class="tip">'+d.tip+'</div>':"")+'</div><div class="eat">'+
        d.meals.map(function(m){return '<div><span>'+m[0]+'</span><span>'+m[1]+'</span></div>'}).join("")+'</div></div>';
    }).join("");
    panes.appendChild(p);
    b.onclick=function(){document.querySelectorAll("#itabs .btn--tab").forEach(function(x){x.setAttribute("aria-selected",x===b)});document.querySelectorAll("#ipanes .pane").forEach(function(x){x.classList.toggle("on",x.dataset.i===b.dataset.i)})};
  });
  if(window.self===window.top){var pb=document.createElement("button");pb.className="btn printbtn";pb.textContent="🖨 일정표 인쇄";pb.onclick=function(){document.body.classList.add("print-itin");window.print()};tabs.appendChild(pb);window.onafterprint=function(){document.body.classList.remove("print-itin")}}
}
})();
