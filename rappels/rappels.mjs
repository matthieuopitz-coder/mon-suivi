// Programme des rappels de « Mon suivi ».
// Lancé par GitHub (fichier .github/workflows/rappels.yml) vers 10 h, 14 h 30, 19 h et 22 h 30, heure de Paris.
// Il regarde ce qui manque dans la journée et envoie une notification seulement s'il manque quelque chose.
import admin from 'firebase-admin';

const MODE = process.env.MODE || 'auto'; // 'auto' (planifié) ou 'test'
const compte = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!compte) { console.error('Secret FIREBASE_SERVICE_ACCOUNT manquant dans GitHub.'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(compte)) });
const db = admin.firestore();

// Créneaux (heure de Paris) et éléments attendus à chaque créneau
const CRENEAUX = [
  { h: '10:00', items: ['nuit', 'petitdej'] },
  { h: '14:30', items: ['nuit', 'petitdej', 'matin', 'dejeuner'] },
  { h: '19:00', items: ['nuit', 'petitdej', 'matin', 'dejeuner', 'apresmidi'] },
  { h: '22:30', items: ['nuit', 'petitdej', 'matin', 'dejeuner', 'apresmidi', 'diner', 'soiree'] }
];
const NOMS = { nuit: 'ta nuit', petitdej: 'petit déj', matin: 'ressenti du matin', dejeuner: 'déjeuner', apresmidi: "ressenti de l'après-midi", diner: 'dîner', soiree: 'ressenti du soir' };

// Date et heure actuelles à Paris (gère l'heure d'été / d'hiver)
const parts = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
const g = t => parts.find(p => p.type === t).value;
const date = `${g('year')}-${g('month')}-${g('day')}`;
const maintenant = +g('hour') * 60 + +g('minute');
const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

// On prend le dernier créneau de la journée déjà passé, même si GitHub lance le programme en retard.
// Chaque créneau n'est envoyé qu'une fois par jour (mémorisé dans « dernierRappel »).
const creneau = [...CRENEAUX].reverse().find(c => toMin(c.h) <= maintenant);
console.log(`Paris : ${date} ${g('hour')}:${g('minute')} · mode ${MODE} · créneau ${creneau ? creneau.h : 'aucun'}`);
if (MODE !== 'test' && !creneau) process.exit(0);

const rempli = (j, k) => k === 'nuit' ? !!j?.nuit?.complete
  : ['petitdej', 'dejeuner', 'diner'].includes(k) ? !!j?.repas?.[k]
  : !!j?.ressenti?.[k];
const listeFr = l => l.length <= 1 ? l[0] : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];

const snap = await db.collectionGroup('meta').get();
let envois = 0;
for (const doc of snap.docs) {
  if (doc.id !== 'notif') continue;
  const n = doc.data();
  const uid = doc.ref.parent.parent.id;
  if (!n.actif || !Array.isArray(n.tokens) || !n.tokens.length) { console.log(`${uid} : aucun téléphone enregistré (ouvre l'appli pour le réenregistrer)`); continue; }

  let body;
  const cle = creneau ? `${date} ${creneau.h}` : '';
  if (MODE === 'test') body = 'Test réussi : les rappels fonctionnent.';
  else if (n.dernierRappel === cle) { console.log(`${uid} : créneau ${creneau.h} déjà traité aujourd'hui`); continue; }
  else {
    await doc.ref.update({ dernierRappel: cle });
    const jour = (await db.doc(`users/${uid}/days/${date}`).get()).data();
    const manque = creneau.items.filter(k => !rempli(jour, k)).map(k => NOMS[k]);
    if (!manque.length) { console.log(`${uid} : tout est rempli, pas de rappel`); continue; }
    body = 'À compléter : ' + (manque.length > 3 ? listeFr([...manque.slice(0, 3), `${manque.length - 3} autre${manque.length > 4 ? 's' : ''}`]) : listeFr(manque));
  }

  const res = await admin.messaging().sendEachForMulticast({
    tokens: n.tokens,
    data: { title: 'Mon suivi', body, url: n.url || '' },
    webpush: { headers: { Urgency: 'high', TTL: '7200' } }
  });
  const perimes = [];
  res.responses.forEach((r, i) => {
    if (r.success) { envois++; return; }
    console.log(`Échec d'envoi : ${r.error?.code} ${r.error?.message} (adresse ${n.tokens[i].slice(0, 12)}…)`);
    if (['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(r.error?.code)) perimes.push(n.tokens[i]);
  });
  if (perimes.length) await doc.ref.update({ tokens: admin.firestore.FieldValue.arrayRemove(...perimes) });
  console.log(`${uid} : « ${body} » envoyé à ${res.successCount} appareil(s)`);
}
console.log(`Terminé : ${envois} notification(s) envoyée(s).`);
process.exit(0);
