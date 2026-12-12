/**
 * Controllo di avvio: uno script che sta dentro la pagina, prima di tutto il resto, così funziona anche
 * quando il codice dell'app non arriva. Tiene gli ultimi errori e:
 *
 * - se un file del codice (/assets, .js o .css) non si carica e dopo 3 secondi l'app non è partita, ricarica la
 *   pagina una volta sola: è il caso di una pagina di una versione vecchia rimasta nella memoria del browser,
 *   e ricaricando arriva quella nuova. Non di nuovo per un minuto, e mai senza rete;
 * - se dopo 12 secondi il codice non è partito, mostra «L'app non è partita» con «Riprova» e lo segnala al
 *   server (errori e stato, niente dati personali). Se il codice parte in ritardo l'avviso se ne va da solo;
 * - se l'app è partita ma la pagina aspetta i dati dal server da più di 8 secondi, lo segnala («in-attesa») e,
 *   quando è tutta la pagina a essere ferma, mostra un avviso che sparisce appena i dati arrivano. L'attesa si
 *   misura da quando è partita la richiesta (window.__aaPending, scritto da use-load): chi ha appena cambiato
 *   pagina non è «fermo». Si riguarda ogni 2 secondi per mezzo minuto, poi basta.
 *
 * È scritto in JavaScript vecchio stile e in una riga perché finisce così com'è in ogni pagina.
 */
const BOX = "position:fixed;left:12px;right:12px;bottom:24px;z-index:99999;background:#1b2420;color:#f3f0e8;border:1px solid #3d5a48;border-radius:16px;padding:14px;font:14px system-ui,sans-serif";
const MAIN = "main.aa-page > .aa-loading:first-child";

export const WATCHDOG = [
  `try{(function(){var W=window,E=W.__aaErr=[],box=null,seen=0;`,
  // segnalazione al server
  `var send=function(kind,extra){try{var b=JSON.stringify({kind:kind,url:location.pathname,ua:navigator.userAgent,errs:E.slice(-6),me:!!localStorage.getItem("aa-me"),tok:!!sessionStorage.getItem("grok-auth.bearer-token"),extra:extra||""});if(navigator.sendBeacon)navigator.sendBeacon("/api/errore",b);else fetch("/api/errore",{method:"POST",body:b,keepalive:true})}catch(e){}};`,
  // ricarica una volta sola, se il codice non è partito
  `var again=function(){try{var k="aa-riparti",n=Date.now();if(W.__aaHydrated||!navigator.onLine||n-Number(sessionStorage.getItem(k)||0)<60000)return;sessionStorage.setItem(k,String(n));if(sessionStorage.getItem(k)!==String(n))return;location.reload()}catch(e){}};`,
  // errori: file che non si caricano ed errori del codice
  `W.addEventListener("error",function(e){var t=e&&e.target;if(t&&t!==W&&(t.src||t.href)){var u=String(t.src||t.href);E.push("carico "+u);if(/\\/assets\\/[^?#]+\\.(js|css)([?#]|$)/.test(u)&&!W.__aaHydrated&&!W.__aaAgain){W.__aaAgain=1;setTimeout(again,3000)}}else{E.push(String(e&&e.message||"errore")+" @"+(e&&e.filename||"")+":"+(e&&e.lineno||""))}},true);`,
  `W.addEventListener("unhandledrejection",function(e){var r=e&&e.reason;E.push("promessa: "+String(r&&(r.stack||r.message)||r).slice(0,300))});`,
  // da quanto la pagina aspetta: la richiesta più vecchia ancora aperta, o da quando si vede il caricamento
  `var waited=function(){var P=W.__aaPending||{},n=Date.now(),m=-1;for(var k in P)m=Math.max(m,n-P[k]);if(m>=0)return m;if(!seen)seen=n;return n-seen};`,
  `var facts=function(){try{var P=W.__aaPending||{},n=Date.now(),c=navigator.connection||{};return Object.keys(P).map(function(k){return k+":"+Math.round((n-P[k])/100)/10+"s"}).join(",")+" | rete "+(c.effectiveType||"?")+" rtt "+(c.rtt==null?"?":c.rtt)+" | sw "+(navigator.serviceWorker&&navigator.serviceWorker.controller?"si":"no")}catch(e){return""}};`,
  // l'avviso, e quando toglierlo: il codice è partito, oppure la pagina non è più ferma
  `var show=function(up){var d=document.createElement("div");d.setAttribute("style","${BOX}");d.innerHTML="<b>"+(up?"Il server risponde piano.":"L'app non è partita.")+"</b><div style='margin-top:6px;font-size:12px;opacity:.8;word-break:break-word'>"+(E.length?E.slice(-2).join(" | ").replace(/[<>&]/g,""):(up?"La pagina sta ancora aspettando i dati: puoi aspettare o riprovare.":"Il codice dell'app non si è avviato."))+"</div><button style='margin-top:10px;padding:10px 14px;border-radius:12px;border:0;background:#3d8a4e;color:#fff;font-weight:600'>Riprova</button>";d.querySelector("button").onclick=function(){location.reload()};document.body.appendChild(d);box=d};`,
  `var tidy=function(up,left){if(!box)return;if(up?!document.querySelector("${MAIN}"):W.__aaHydrated){box.remove();box=null;return}if(left>0)setTimeout(function(){tidy(up,left-1)},1000)};`,
  `var check=function(left){if(!W.__aaHydrated){send("non-partita",facts());show(false);tidy(false,120);return}if(!navigator.onLine||!document.querySelector(".aa-loading"))return;if(waited()<8000){if(left>0)setTimeout(function(){check(left-1)},2000);return}send("in-attesa",facts());if(document.querySelector("${MAIN}")){show(true);tidy(true,120)}};`,
  `setTimeout(function(){check(14)},12000)})()}catch(e){}`,
].join("");
