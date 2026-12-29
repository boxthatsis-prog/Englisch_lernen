import { Kopf } from '../teile/teile.tsx';
import { Symbol } from '../teile/symbole.tsx';

export const Mehr = () => (
  <div className="seite">
    <Kopf titel="Mehr" />
    <ul className="menue">
      <li><a href="#/standtest"><Symbol name="suche" /><span><strong>Standtest</strong><small>Auf welchem Stand bist du?</small></span><Symbol name="weiter" /></a></li>
      <li><a href="#/fortschritt"><Symbol name="fortschritt" /><span><strong>Fortschritt</strong><small>Was du schon kannst und wie viel du gelernt hast</small></span><Symbol name="weiter" /></a></li>
      <li><a href="#/ueben/wortschatz"><Symbol name="buch" /><span><strong>Wortschatz</strong><small>Alle gelernten und eigenen Wörter</small></span><Symbol name="weiter" /></a></li>
      <li><a href="#/ueben/fehler"><Symbol name="fehler" /><span><strong>Fehlerheft</strong><small>Deine letzten Fehler mit Erklärung</small></span><Symbol name="weiter" /></a></li>
      <li><a href="#/einstellungen/ki"><Symbol name="lehrer" /><span><strong>KI, Modell und Denkaufwand</strong><small>Anbieter, Schlüssel, Kosten</small></span><Symbol name="weiter" /></a></li>
      <li><a href="#/einstellungen/abgleich"><Symbol name="geraete" /><span><strong>PC und Handy abgleichen</strong><small>Mit demselben Stand auf beiden Geräten lernen</small></span><Symbol name="weiter" /></a></li>
      <li><a href="#/einstellungen"><Symbol name="zahnrad" /><span><strong>Einstellungen</strong><small>Tagesziel, Stimme, Aussehen, Sicherung</small></span><Symbol name="weiter" /></a></li>
    </ul>
  </div>
);
