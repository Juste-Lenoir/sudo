// Programme de l'année (référentiel de la formation), recopié des photos du document du centre.
// Activités clés → compétences → savoir-faire (ce qu'on doit savoir faire) et savoirs (ce qu'on doit comprendre).
// Les savoir-faire marqués « projet » étaient surlignés dans le document (réalisations importantes).
// Pour corriger le programme : modifie ce fichier, les identifiants (ex. « ls3 ») doivent rester les mêmes.
import { getKV, setKV, dbAll } from './store.js';

export const PROGRAMME = [
  { id: 'base', titre: 'Utiliser les fonctionnalités de base d\'un ordinateur', domaine: 'windows', competences: [
    { id: 'env', titre: 'Gérer l\'environnement numérique', faire: [
      ['env1', 'Utiliser les périphériques de l\'ordinateur de façon efficiente (souris, clavier, clés USB…)'],
      ['env2', 'Gérer l\'arborescence Windows'],
    ], savoirs: ['Connaître toutes les touches du clavier, les fonctionnalités de la souris et des principaux périphériques (clés USB, imprimante…)', 'Comprendre les principes de la navigation Windows et des fichiers / dossiers'] },
    { id: 'bur', titre: 'Gérer la bureautique', faire: [
      ['bur1', 'Créer des documents personnalisés dans Word'],
      ['bur2', 'Créer des documents personnalisés dans Excel'],
    ], savoirs: ['Maîtriser les fonctionnalités de Microsoft Word', 'Maîtriser les fonctionnalités de base de Microsoft Excel'] },
    { id: 'mail', titre: 'Gérer ses mails', faire: [
      ['mail1', 'Utiliser une boîte mail pour communiquer de façon efficace'],
    ], savoirs: ['Maîtriser les fonctionnalités de base d\'une boîte mail'] },
  ] },
  { id: 'hard', titre: 'Assurer l\'assemblage et la maintenance matérielle d\'un ordinateur', domaine: 'materiel', competences: [
    { id: 'mont', titre: 'Monter et démonter un ordinateur', faire: [
      ['mont1', 'Installer et configurer tous les périphériques d\'entrées et de sorties'],
      ['mont2', 'Installer et configurer tous les composants d\'un PC'],
      ['mont3', 'Réaliser une configuration auprès de différents fournisseurs'],
      ['mont4', 'Monter et démonter 3 tours desktop et 3 portables de la classe'],
      ['mont5', 'Réaliser un guide de montage d\'une tour ATX moyenne', true],
    ], savoirs: ['Connaissance des périphériques d\'entrées et de sorties', 'Connaissance des composants qui composent l\'ordinateur', 'Pratique de la veille informatique', 'Connaissance des pratiques de montage d\'un ordinateur', 'Connaissance des activités 7, 8, 9 et 10'] },
    { id: 'mhw', titre: 'Maintenance hardware', faire: [
      ['mhw1', 'Détecter une panne matérielle et y remédier : gestion du parc informatique de Perspectives et Repair cafés', true],
    ], savoirs: ['Être autodidacte, orienté solution, persévérant, pragmatique'] },
  ] },
  { id: 'soft', titre: 'Assurer la maintenance logicielle d\'un ordinateur', domaine: 'windows', competences: [
    { id: 'rep', titre: 'Réparer les logiciels d\'un ordinateur', faire: [
      ['rep1', 'Réaliser une clé multiboot Ventoy / Medicat'],
      ['rep2', 'Configurer le BIOS'],
      ['rep3', 'Mettre à jour les drivers'],
      ['rep4', 'Nettoyer un ordinateur'],
      ['rep5', 'Optimiser l\'utilisation d\'un ordinateur'],
      ['rep6', 'Formater un ordinateur et installer Windows'],
      ['rep7', 'Faire une image disque et la charger en local'],
      ['rep8', 'Faire une image disque et la charger en réseau', true],
      ['rep9', 'Connecter un lecteur réseau et une imprimante réseau sous Linux'],
      ['rep10', 'Formater un ordinateur et installer Ubuntu, Debian, Fedora + gérer plusieurs disques durs'],
      ['rep11', 'Utiliser les commandes de base pour étudier les paramètres IP'],
      ['rep12', 'Utiliser les commandes de base pour étudier les paramètres DNS'],
    ], savoirs: ['Comprendre l\'amorçage d\'un système d\'exploitation, les images disques, les systèmes de fichiers, Legacy / UEFI, les partitions', 'Comprendre la mémoire ROM, la pile système ; savoir chercher sur Internet pour s\'adapter au système en place', 'Connaître des outils efficaces pour trouver les bons drivers et identifier les composants de chaque ordinateur démonté', 'Connaître les principaux logiciels de nettoyage vus au cours', 'Connaître le panneau de configuration, la base de registre, la barre des tâches, le bureau', 'Avoir bien compris les activités 13 et 14', 'Comprendre le concept d\'images disques', 'Comprendre le modèle clients / serveurs et le réseau local en étoile', 'Commandes Linux : cd, mkdir, mount, nano, fstab, lsblk, chmod, chown, apt, rm, rmdir…', 'Faire la différence entre LAN et WAN, et entre adressage statique et dynamique', 'Comprendre DNS, URL et adresse IP', 'Comprendre le fonctionnement du protocole TCP/IP'] },
  ] },
  { id: 'lan', titre: 'Assurer le fonctionnement d\'un réseau local', domaine: 'reseau', competences: [
    { id: 'rs', titre: 'Administrer un réseau simple', faire: [
      ['rs1', 'Configurer un routeur'],
      ['rs2', 'Créer des câbles réseaux'],
      ['rs3', 'Installer et configurer un NAS (OpenMediaVault)', true],
      ['rs4', 'Identifier un dysfonctionnement dans le réseau'],
    ], savoirs: ['Savoir ce qu\'est une pince à sertir (activité 8)', 'Comprendre le principe de disque réseau et d\'autorisations', 'Être autodidacte, orienté solution, persévérant, pragmatique'] },
  ] },
  { id: 'sys', titre: 'Administrer un système', domaine: 'winserver', competences: [
    { id: 'vm', titre: 'Utiliser les machines virtuelles', faire: [
      ['vm1', 'Créer et configurer des machines virtuelles'],
    ], savoirs: ['Connaissance de VMware, et plus tard de Proxmox'] },
    { id: 'ls', titre: 'Administrer un serveur Linux', faire: [
      ['ls1', 'Créer un NAS avec Ubuntu Server / Debian avec ACL'],
      ['ls2', 'Installer et configurer un serveur Linux avec 2 cartes réseau'],
      ['ls3', 'Installer et configurer les services réseau : DHCP, DNS, NAT'],
      ['ls4', 'Installer et configurer Samba Active Directory pour créer un contrôleur de domaine sous Linux'],
      ['ls5', 'Installer et configurer un proxy'],
      ['ls6', 'Installer et configurer une porte dérobée avec une clé SSH'],
      ['ls7', 'Monter et configurer un serveur sur base d\'un cahier des charges (projet atec.local)', true],
    ], savoirs: ['Avoir bien compris les activités 21, 24 et 26', 'Ensemble du contenu Linux'] },
    { id: 'ws', titre: 'Administrer un serveur Windows', faire: [
      ['ws1', 'Installer et configurer un serveur Windows avec 2 cartes réseau'],
      ['ws2', 'Installer et configurer les services réseau : DHCP, DNS, NAT'],
      ['ws3', 'Installer et configurer un contrôleur de domaine Active Directory'],
      ['ws4', 'Créer un NAS avec Windows Server avec ACL'],
      ['ws5', 'Gérer les ressources d\'un DC : sessions itinérantes, dossiers personnels, utilisateurs, unités d\'organisation'],
      ['ws6', 'Stratégies de groupe : fonds d\'écran, raccourcis, lecteurs réseau'],
      ['ws7', 'Stratégies de groupe : imprimantes, proxy, clés de registre'],
      ['ws8', 'Stratégies de groupe : tâches planifiées, logiciels, blocage USB'],
      ['ws9', 'Installer et configurer une porte dérobée avec une clé SSH'],
      ['ws10', 'Installer et configurer Windows Admin Center'],
      ['ws11', 'Utiliser WDS pour des installations automatisées à partir d\'images capturées avec Sysprep'],
      ['ws12', 'Monter et configurer un serveur sur base d\'un cahier des charges (projet multimedia.lan)', true],
    ], savoirs: ['Avoir bien compris les activités 21, 26 et 32', 'Ensemble du contenu Windows Server'] },
  ] },
  { id: 'net', titre: 'Administrer un réseau', domaine: 'reseau', competences: [
    { id: 'gns', titre: 'Graphic Network Simulator (GNS3)', faire: [
      ['gns1', 'Installer et configurer GNS3'],
      ['gns2', 'Installer et configurer un routeur Cisco'],
      ['gns3', 'Installer et configurer un smartswitch'],
      ['gns4', 'Configurer un trunk'],
      ['gns5', 'Configurer des VLAN'],
      ['gns6', 'Créer un réseau avec plusieurs VLAN'],
      ['gns7', 'Lier des routeurs et des smartswitchs'],
      ['gns8', 'Connecter des périphériques réseau dans plusieurs VLAN avec les machines VMware faites jusqu\'à présent'],
    ], savoirs: ['Avoir bien compris les machines virtuelles et les réseaux virtuels de VMware', 'Principes réseau vus au cours, en particulier ip_forward, iptables, ifconfig, netplan', 'Utilisation de PuTTY et des clés SSH', 'Ensemble du contenu Réseaux', 'Avoir réalisé tous les ateliers transversaux'] },
    { id: 'cis', titre: 'Cisco (matériel réel)', faire: [
      ['cis1', 'Installer et configurer un routeur Cisco'],
      ['cis2', 'Installer et configurer un smartswitch'],
      ['cis3', 'Se connecter sur un port console'],
      ['cis4', 'Installer un IOS via le terminal'],
      ['cis5', 'Configurer un trunk'],
      ['cis6', 'Configurer des VLAN'],
      ['cis7', 'Optimiser le trafic réseau'],
      ['cis8', 'Créer un réseau avec plusieurs VLAN'],
      ['cis9', 'Lier des routeurs et des smartswitchs'],
      ['cis10', 'Connecter des périphériques réseau dans plusieurs VLAN : imprimantes, serveurs, clients…'],
      ['cis11', 'Réaliser une architecture réseau avec cahier des charges (projet PL Vinck)', true],
    ], savoirs: ['Fonctionnement d\'un serveur routeur Linux / Windows : ip_forward, iptables, ifconfig, netplan', 'Ensemble du contenu Réseaux', 'Avoir réalisé et réussi tous les ateliers de type projet'] },
  ] },
];

// Liste à plat de tous les savoir-faire, avec leur compétence et leur activité.
export const SAVOIR_FAIRE = PROGRAMME.flatMap(a => a.competences.flatMap(c => c.faire.map(([id, t, projet]) => ({ id, t, projet: !!projet, comp: c, act: a }))));
export const sf = id => SAVOIR_FAIRE.find(x => x.id === id);

// Version courte pour l'assistant (dans chaque consigne).
export const PROGRAMME_COURT = PROGRAMME.map(a => `${a.titre} : ${a.competences.map(c => `${c.titre} (${c.faire.map(f => f[1].replace(/ \(.*?\)$/, '')).slice(0, 6).join(' ; ')}${c.faire.length > 6 ? ' ; …' : ''})`).join(' | ')}`).join('\n');

// Version avec identifiants, pour rattacher un atelier au programme.
export const PROGRAMME_IDS = SAVOIR_FAIRE.map(x => `${x.id} = ${x.t}`).join('\n');

export const PROJETS = 'atec.local (serveur Linux), multimedia.lan (serveur Windows), PL Vinck (architecture réseau Cisco), guide de montage d\'une tour ATX, gestion du parc de Perspectives et Repair cafés, NAS OpenMediaVault, image disque en réseau';

// ---- Suivi : savoir-faire acquis (coché par l'apprenant) et ateliers rattachés ----
export const getAcquis = () => getKV('programme-acquis', {});
export const setAcquis = v => setKV('programme-acquis', v);

// État de chaque savoir-faire : ateliers rattachés, atelier terminé, acquis.
export async function etatProgramme() {
  const [ateliers, acquis] = await Promise.all([dbAll('ateliers'), getAcquis()]);
  const etat = {};
  for (const x of SAVOIR_FAIRE) etat[x.id] = { ateliers: [], termine: false, acquis: !!acquis[x.id] };
  for (const at of ateliers) {
    const fini = (at.steps || []).length > 0 && at.steps.every(s => s.done);
    for (const id of at.programme || []) {
      if (!etat[id]) continue;
      etat[id].ateliers.push({ id: at.id, title: at.title, fini });
      if (fini) etat[id].termine = true;
    }
  }
  return etat;
}
