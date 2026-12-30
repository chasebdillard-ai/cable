/* start (after the app's APP definition) */
window.addEventListener("hashchange", function () { var h = (location.hash || "").replace("#", ""); if (S.me && S.me.owner && h !== CUR && APP.tabs.some(function (t) { return t[0] === h; })) go(h, true); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {});
S.tok = tokLoad(); check();
