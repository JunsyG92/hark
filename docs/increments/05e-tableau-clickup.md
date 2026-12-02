# Tableau façon ClickUp : lisible dans la durée

Demande : « l'expérience peut vite être surchargée avec les tâches si on ne les supprime pas ; part dans le délire ClickUp ».

## Fait
- **Moteur** : `tasks.completed_at` (posé à l'entrée dans « Fait », conservé si on réordonne, effacé si la tâche en sort) et
  `tasks.archived_at` (migration `0008`). `GET /v1/tasks` = le tableau (non archivées) ; `?archived=true` = l'archive.
  `POST /v1/tasks/{id}/archive|unarchive`, `POST /v1/tasks/archive-done`, `GET|PATCH /v1/settings/board`
  (`archive_done_after_days`, défaut 7, 0 = jamais). L'archivage automatique s'applique à chaque lecture du tableau.
- **Interface** : lignes compactes (rond de statut cliquable → menu des statuts + Archiver ; drapeau de priorité ; échéance
  colorée ; avatar), en-têtes de statut colorés, recherche, filtres En retard / Pour aujourd'hui, tri par échéance ou priorité
  (mémorisé), compteur « N en retard », « Tout archiver », vue **Archivées** (recherche, restaurer, supprimer avec
  confirmation), bouton « Archiver » dans la fenêtre d'une tâche, Réglages → Tableau.

## Tester à la main
1. Clique sur le rond d'une tâche → choisis « En cours » : elle change de groupe, sans ouvrir la tâche.
2. Mets une échéance passée sur une tâche : « 1 en retard » apparaît ; clique dessus.
3. Sur « Fait » → « Tout archiver » (confirmation) → « N tâches archivées · voir » → Restaurer.
4. Réglages → Tableau → « Après 1 jour » : les tâches terminées depuis plus d'un jour disparaissent du tableau.

## Limites
- Le tri (échéance/priorité) n'affecte que l'affichage : le glisser-déposer garde l'ordre manuel.
- Pas de sous-tâches, de statuts personnalisés ni de priorité « Urgente » (seulement basse / normale / haute).
