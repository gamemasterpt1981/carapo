# Carapô

Jogo de cartas inspirado na banca russa / crapette (aqui chamado Carapô), para jogar em família no telemóvel.

- **Contra o computador** — corre só no browser.
- **Contra uma pessoa** — "Convidar alguém" gera um link + QR code. O jogo passa diretamente entre os dois
  browsers (WebRTC via PeerJS); o servidor público do PeerJS só serve para os dois se encontrarem.
  O link tem um código aleatório de 12 letras; o primeiro a entrar fica "dono" do lugar e mais ninguém entra.
- Quem cria o convite é o anfitrião: guarda o jogo no seu telemóvel e tem de ter a página aberta para jogar.
  Se a página fechar, abrir o mesmo link (ou "Jogos em curso") retoma o jogo.

Ficheiros: `index.html`, `style.css`, `engine.js` (regras + computador), `app.js` (ecrã, toques, ligação).
Teste das regras: `node test/sim.js 300` (300 jogos computador contra computador).

Correr localmente: `python -m http.server 8123 --directory C:/git/crapete` e abrir http://localhost:8123.
Para jogar com outras pessoas tem de estar publicado num endereço https (ex.: GitHub Pages) — são só ficheiros estáticos.
