// French for the InkCommons Core page.
// English page text stays in the HTML.
window.InkCommonsI18n.add({
  en: {},
  fr: {
    "core.meta": "Découvrez comment InkCommons Core gère les traits à main levée, les dessins modifiables et le stockage dans une application web.",
    "core.lead": "Saisissez un trait de stylet, dessinez un diagramme et rouvrez-le pour le modifier. Core fournit des composants web expérimentaux aux applications qui gèrent elles-mêmes leurs notes et leurs fichiers.",
    "core.button": "Voir l’éditeur de dessin →",
    "core.toc.ink": "Encre à main levée",
    "core.toc.editor": "Éditeur de dessin",
    "core.toc.plugin": "Intégration dans l’hôte",
    "core.toc.build": "Compiler en local",
    "core.ink.1": "Utilisez <code>@inkcommons/core</code> pour lire et écrire des traits à main levée en InkML. Le format complet peut stocker les coordonnées, la pression, l’inclinaison, le temps au sein de chaque trait et les intervalles entre les traits. Le mode compact laisse de côté le temps et l’inclinaison.",
    "core.ink.2": "La lecture peut normaliser les coordonnées et la pression. Gardez le fichier d’origine quand vous importez un InkML inconnu. Le codec à main levée ne peut pas préserver toutes les constructions InkML, ni les formes et le texte d’un dessin composite.",
    "core.editor.1": "Utilisez <code>@inkcommons/core/editor</code> pour l’éditeur web, les dessins SVG modifiables et la suppression explicite des données de temps. Chargez <code>@inkcommons/core/editor/styles.css</code> et <code>@inkcommons/core/editor/timeline.css</code> dans la zone de l’éditeur.",
    "core.editor.2": "L’hôte se charge de l’intégration aux notes, des autorisations, du stockage des fichiers et de la durée de vie de l’éditeur. Pour gérer dans l’hôte les préférences et les signatures mémorisées, utilisez <code>@inkcommons/core/editor/host</code> et fournissez une implémentation d’<code>EditorStorage</code>. L’éditeur accepte un signal d’interruption pour l’annulation.",
    "core.editor.3": "<a href=\"../obsidian/#examples\">Essayez un dessin de circuit modifiable</a>, avec des symboles reliés, une image locale, de l’encre et un organigramme. Core conserve ces objets dans leur ordre d’affichage au sein d’un SVG composite. Un objet Mermaid garde sa source, sa position, ses dimensions et son dernier aperçu valide. L’hôte fournit un moteur de rendu isolé pour les modifications de la source.",
    "core.plugin.h2": "Connecter un éditeur de notes",
    "core.plugin.1": "InkCommons Plugin coordonne les commandes de dessin, les aperçus et la relecture. L’application fournit la sélection dans la note, les autorisations sur les fichiers et le contrôle des révisions. Utilisez un jeton de sélection opaque pour que l’hôte insère un lien à l’endroit exact une fois le dessin terminé.",
    "core.plugin.2": "Si un dessin a été enregistré alors que la note a changé, montrez le chemin du fichier non relié. Si l’issue d’une opération est inconnue, vérifiez le coffre avant de réessayer.",
    "core.plugin.3": "La couche de frappe, facultative, dessine en cursive par-dessus le contenu choisi d’un document modifiable. Le texte d’origine reste disponible pour la sélection, la recherche et l’annulation. <a href=\"../obsidian/#live-preview\">Comparez les réglages de Live Preview</a> ou <a href=\"https://github.com/InkCommons/inkcommons-plugin\">consultez le code source du module commun</a>.",
    "core.build.1": "Avec Git et Node.js installés, lancez ces commandes pour compiler les paquets JavaScript et les déclarations TypeScript.",
    "core.build.2": "Avec Playwright Chromium installé, lancez <code>npm run test:browser</code> pour vérifier le stockage de l’hôte. Core est sous licence MIT. Les mentions des dépendances figurent dans <code>THIRD-PARTY-LICENSES</code>.",
  },
});
