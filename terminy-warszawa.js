/* Wspólne obliczenia dla automatu i podglądu motywu. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YEMTerminyWarszawa = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });

  function czesci(data = new Date()) {
    const pola = Object.fromEntries(format.formatToParts(data).map(p => [p.type, Number(p.value)]));
    return { rok: pola.year, mies: pola.month, dzien: pola.day, godz: pola.hour, min: pola.minute, sek: pola.second };
  }

  function dataKalendarza(c, przesuniecie = 0) {
    return new Date(Date.UTC(c.rok, c.mies - 1, c.dzien + przesuniecie));
  }


  function oknoRezerwacji(teraz = new Date(), liczbaDni = 2) {
    const t=czesci(teraz), dt=dataKalendarza(t).getUTCDay();
    if(t.godz>=19 || dt===4 || dt===5) return [];
    const dni=[];
    for(let k=2;k<=3 && dni.length<liczbaDni;k++){
      const d=dataKalendarza(t,k);
      if(d.getUTCDay()>=2 && d.getUTCDay()<=5) dni.push(model(d));
    }
    return dni;
  }
  function model(d){
    return {rok:d.getUTCFullYear(),mies:d.getUTCMonth()+1,dzien:d.getUTCDate(),dt:d.getUTCDay(),odGodz:0};
  }
  function planWariantow(teraz,ile){
    const t=czesci(teraz), dni=[];
    for(let k=2;dni.length<ile;k++){
      const d=dataKalendarza(t,k);
      if(d.getUTCDay()>=2 && d.getUTCDay()<=5) dni.push(model(d));
    }
    return dni;
  }
  function zamkniecieDla(teraz=new Date()){
    const t=czesci(teraz);
    const utc=Date.UTC(t.rok,t.mies-1,t.dzien,19);
    return utc-(czesci(new Date(utc)).godz-19)*3600000;
  }
  return {czesci,dataKalendarza,oknoRezerwacji,zamkniecieDla,planWariantow};
});
