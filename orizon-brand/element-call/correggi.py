#!/usr/bin/env python3
"""Orizon: copia corretta dello script di Element Call 0.23.0, quello dentro Element Web 1.12.27.

Quando si entra in chiamata senza la schermata «Entra in chiamata» (per esempio rispondendo dall'avviso), Element Call decide
una volta sola cosa mandare. Un microfono che il computer elenca un attimo dopo risultava acceso, ma la voce non partiva mai.
Element Call l'ha corretto nella 0.29 (https://github.com/element-hq/element-call/pull/4485, src/state/MuteStates.ts):
questa è la stessa correzione, già messa nell'app Android 26.12.30.

La voce di ognuno è cifrata con una chiave, che viaggia con il nome di chi parla. Da Element Call 0.30 (Element X da dicembre 2026)
quel nome deve essere utente e dispositivo, mentre la 0.23 ne manda uno a caso: chi ha Element X vedeva entrare chi chiama dal
computer ma non lo sentiva. Qui la chiave parte con il nome che vogliono le versioni nuove; quelle vecchie non lo guardano.

Uso: python3 orizon-brand/element-call/correggi.py <widgets/element-call/assets/index-D9F2Upeh.js di Element Web>
Il file corretto lo usano il desktop (lo copia prepara-webapp.py) e il sito (Caddy lo dà al posto dell'originale).
Quando Element Web avrà Element Call 0.30 o più nuovo questa cartella va riguardata: prepara-webapp.py si ferma e lo ricorda.
"""
import hashlib
import pathlib
import sys

ORIGINALE = "da966a3b186d898aca5e85202b22f6090dd86698004b2af980da78561dd08437"
USCITA = pathlib.Path(__file__).resolve().parent / "index-D9F2Upeh.js"

CAMBI = [
    (
        "let t=this.enabledByDefault,n=new wJ,r=new wJ,i=new TJ(!1),",
        "let ozInCall=this.handler$.value!==J9,ozWanted=ozInCall&&this.ozSeen?!1:this.enabledByDefault;this.ozSeen=!0;"
        "let t=ozInCall?!1:ozWanted,n=new wJ,r=new wJ,i=new TJ(!1),",
    ),
    (
        "enabled$:new CJ(e=>{e.next(t);let n=this.enabledByDefault,r=async()=>",
        "enabled$:new CJ(e=>{e.next(t);let n=ozWanted,r=async()=>",
    ),
    (
        "r().catch(e=>{N.error(`MuteState: handler error`,e)}))});return()=>{o.unsubscribe(),i.complete()}}),syncing$:i}",
        "r().catch(e=>{N.error(`MuteState: handler error`,e)}))});"
        "t!==n&&(i.next(!0),r().catch(e=>{N.error(`MuteState: handler error`,e)}));"
        "return()=>{o.unsubscribe(),i.complete()}}),syncing$:i}",
    ),
    (
        "member:{claimed_device_id:r.membership.deviceId,id:r.membership.memberId},session:",
        "member:{claimed_device_id:r.membership.deviceId,id:`${r.membership.userId}:${r.membership.deviceId}`},session:",
    ),
]


def main():
    script = pathlib.Path(sys.argv[1]).read_bytes()
    if hashlib.sha256(script).hexdigest() != ORIGINALE:
        sys.exit("ERRORE: non è lo script di Element Call 0.23.0, la correzione va riguardata")
    testo = script.decode()
    for prima, dopo in CAMBI:
        if testo.count(prima) != 1:
            sys.exit(f"ERRORE: trovato {testo.count(prima)} volte invece di una: {prima[:60]}")
        testo = testo.replace(prima, dopo)
    USCITA.write_text(testo, encoding="utf-8")
    print("scritto", USCITA)


if __name__ == "__main__":
    main()
