name: Rappels

on:
  schedule:
    # Heures UTC : chaque créneau est prévu deux fois (heure d'hiver et heure d'été).
    # Le programme ne garde que celle qui correspond à l'heure de Paris.
    - cron: '0 8,9 * * *'     # 10 h
    - cron: '30 12,13 * * *'  # 14 h 30
    - cron: '0 17,18 * * *'   # 19 h
    - cron: '30 20,21 * * *'  # 22 h 30
  workflow_dispatch:
    inputs:
      mode:
        description: "test = envoyer tout de suite une notification de test"
        type: choice
        options: [test, auto]
        default: test

permissions:
  contents: write

jobs:
  rappels:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Installer Firebase
        working-directory: rappels
        run: npm install --no-save --no-package-lock firebase-admin@12

      - name: Envoyer les rappels
        run: node rappels/rappels.mjs
        env:
          FIREBASE_SERVICE_ACCOUNT: ${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
          MODE: ${{ inputs.mode || 'auto' }}

      # GitHub met en pause les tâches planifiées d'un dépôt sans activité pendant 60 jours.
      # Le 1er et le 15 du mois, on note la date dans un petit fichier pour garder le dépôt actif.
      - name: Garder le dépôt actif
        if: github.event_name == 'schedule'
        run: |
          d=$(date -u +%d); h=$(date -u +%H)
          if { [ "$d" = "01" ] || [ "$d" = "15" ]; } && { [ "$h" = "08" ] || [ "$h" = "09" ]; }; then
            date -u > rappels/derniere-activite.txt
            git config user.name "github-actions"
            git config user.email "github-actions@users.noreply.github.com"
            git add rappels/derniere-activite.txt
            git commit -m "Maintien des rappels" && git push || true
          fi
