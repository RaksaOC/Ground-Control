<picture><source media="(prefers-color-scheme: dark)" srcset="docs/mark-light.svg"><img src="docs/mark.svg" alt="" width="96"></picture>

# Ground Control

**A desktop for your server.**

An app for macOS, Windows and Linux that shows a Linux server as a desktop: live numbers, Docker apps and containers, deploys that roll back, logs, databases with nightly backups, files, services, the firewall and a terminal. It uses the `ssh` that is already on your computer, with your keys and your `~/.ssh/config`. No port is opened, and nothing is installed on the server.

**[Website](https://ground-control.chanraksa.com)** · **[Try it in the browser](https://ground-control.chanraksa.com/demo/)** · **[Download](https://github.com/RaksaOC/Ground-Control/releases/latest)** · macOS 13+ · Windows 10 and 11 · Linux

![Monitor: processor, memory, network and disk, live](docs/images/monitor.webp)

The pictures here show the made-up server that comes with the app. Choose **Try it without a server** on the first screen to use it yourself.

### When something breaks
Ground Control works out what stopped, why, what depends on it, and what would fix it. The button does that one thing. **Ask** explains it in words.

<table>
  <tr>
    <td><img src="docs/images/fix.webp" alt="A problem window: redis isn't running, why, what it breaks and a button to start it"><br><sub>What broke, what it takes down, and the fix</sub></td>
    <td><img src="docs/images/map.webp" alt="A map of containers with lines between those that need each other"><br><sub>The map: read from the containers' own settings</sub></td>
  </tr>
</table>

### Timeline
Restarts, crashes, deploys, failed services and everything you changed, in order, with the numbers above it. **Look back in time** turns the whole desktop to any minute of the last 31 days. While you're in the past, nothing can be changed.

![Timeline](docs/images/timeline.webp)

### Apps and deploys
Every folder with a compose file is an app, with its versions, compose file and secrets. A deploy pulls the image, starts it and waits up to five minutes for it to be healthy. If it isn't, the old version is put back and started again. With `gh` on your computer you also see the commits and what changed, and can turn a repository into a running app.

<table>
  <tr>
    <td><img src="docs/images/deploys.webp" alt="A list of commits with buttons to go back to each"><br><sub>Deploys: what's live, what changed, go back</sub></td>
    <td><img src="docs/images/apps.webp" alt="Apps with their address, version and state"><br><sub>Apps</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/app.webp" alt="One app with its containers"><br><sub>One app: containers, logs, shell</sub></td>
    <td><img src="docs/images/newapp.webp" alt="Making a new app from a GitHub repository or an image"><br><sub>A new app from a repository or an image</sub></td>
  </tr>
</table>

### Everything else
<table>
  <tr>
    <td><img src="docs/images/containers.webp" alt="All containers with processor, memory, version and state"><br><sub>Containers</sub></td>
    <td><img src="docs/images/logs.webp" alt="A live log"><br><sub>Logs: live, searchable, four at a time</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/databases.webp" alt="Tables of a PostgreSQL database"><br><sub>Databases: PostgreSQL and MongoDB, with nightly backups</sub></td>
    <td><img src="docs/images/files.webp" alt="Files on the server"><br><sub>Files: edit, upload, quick look, trash</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/terminal.webp" alt="A terminal"><br><sub>Terminal, on the server or in a container</sub></td>
    <td><img src="docs/images/sites.webp" alt="Websites with their state, speed and certificate"><br><sub>Websites: up, speed, certificate</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/storage.webp" alt="What can be cleaned and when the disk will be full"><br><sub>Storage: what to clean, and when the disk is full</sub></td>
    <td><img src="docs/images/security.webp" alt="Firewall rules"><br><sub>Security: firewall, bans, open ports, sign-ins, updates</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/services.webp" alt="systemd services"><br><sub>Services, timers and cron</sub></td>
    <td><img src="docs/images/ask.webp" alt="Ask about your server"><br><sub>Ask: questions in plain words</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/light.webp" alt="The light look"><br><sub>Light</sub></td>
    <td><img src="docs/images/settings.webp" alt="Settings with themes"><br><sub>15 more themes</sub></td>
  </tr>
</table>

## Connect
You need a Linux server you can sign in to with SSH. If `ssh you@server` works in a terminal, Ground Control works too.

<p>
  <img src="docs/images/welcome-1.webp" width="49%" alt="Welcome">
  <img src="docs/images/welcome-2.webp" width="49%" alt="Type the address and compare the fingerprint">
  <img src="docs/images/welcome-3.webp" width="49%" alt="What the server has">
  <img src="docs/images/welcome-4.webp" width="49%" alt="Ready">
</p>

1. **Pick the server.** The names in your `~/.ssh/config` are already listed, with their port, key and jump host. Or type `you@address`.
2. **Compare the fingerprint** if this computer hasn't met the server before. On the server: `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`
3. **No key there yet?** The app asks for your password once and puts your key on the server. The password goes to `ssh` and isn't saved. By hand it is `ssh-copy-id you@address`.
4. **See what it found.** Anything missing comes with the command that adds it. Only the first row is needed:

| On the server | Gives you | If it's missing |
|---|---|---|
| SSH and bash | Files, terminal, processes | Needed |
| Python 3 | Live numbers, history | `sudo apt install -y python3` |
| Docker and Compose | Apps, containers, deploys, databases | `curl -fsSL https://get.docker.com \| sudo sh` |
| Your user in the `docker` group | The same, without sudo | `sudo usermod -aG docker $USER` |
| systemd | Services, system log | Those pages stay empty |
| sudo without a password | Services, firewall, updates | You can leave it. Those pages say what they can't do |
| Traefik | Web addresses for new apps | New apps use a published port |

More than one server? Add them in Settings → Servers and switch from the menu bar.

## Install
Files are on the [releases page](https://github.com/RaksaOC/Ground-Control/releases/latest), with checksums in `SHA256SUMS.txt`. The app isn't signed with a paid certificate, so each system asks once.

| System | File | First launch |
|---|---|---|
| macOS, Apple silicon | `mac-arm64.dmg` | Open it once, then System Settings → Privacy & Security → **Open Anyway** |
| macOS, Intel | `mac-x64.dmg` | The same |
| Windows 10, 11 | `win-x64.exe`, `win-arm64.exe` | **More info → Run anyway** |
| Debian, Ubuntu | `linux-amd64.deb` | `sudo apt install ./Ground-Control-*.deb` |
| Other Linux | `linux-x86_64.AppImage`, `linux-x64.tar.gz` | `chmod +x`, then open it |

Windows uses its own OpenSSH client (Settings → System → Optional features, if it's missing).

Two features borrow programs from your computer, and are off without them: `gh` for commits, builds and new apps, and [Claude Code](https://claude.com/claude-code) for Ask.

## How it works
```
 window ──names an action──▶ main process ──one checked command──▶ ssh ══ port 22 ══▶ sshd ──▶ docker, systemctl, files
```

- **The window can't send commands.** It names an action from the list in `src/backend/services/operations` and passes values. Each value is checked there before it goes into a command. Only the terminal sends what you type.
- **One connection is shared.** macOS and Linux use ssh's own ControlMaster. The ssh in Windows can't do that, so `src/backend/core/mux.ts` carries everything over one session.
- **Live numbers** come from `src/backend/services/agent.py`. It is sent over SSH, runs from memory, and ends when the app closes.
- **History** is one line a minute, kept on your computer for 31 days. If you turn on recording, one script and one cron line do the same on the server while your computer is off. Turning it off removes both.

| Where | What |
|---|---|
| `src/models` | The shapes both sides share: servers, live numbers, settings, every action and its answer |
| `src/backend/main.ts`, `preload.ts`, `app/` | The desktop app's own side: windows, menu, settings, and the one bridge to the window |
| `src/backend/core` | The SSH connection, the checks on every value, taking secrets out |
| `src/backend/services` | The first hello, live numbers, history, database copies, Ask |
| `src/backend/services/operations` | Every action the window may ask for, one file per subject |
| `src/frontend/lib` | Building pages, dialogs, charts, live data |
| `src/frontend/services` | What needs no screen: `brain.ts` works out what's wrong, `demo.ts` is the made-up server |
| `src/frontend/shell`, `apps` | The desktop, and one file per app |
| `src/tests` | The tests, and a stand-in server |
| `public/` | Pages, styles, fonts and icons, as they are |
| `web/` | The website |

It is TypeScript, checked strictly. `src/models/ops.ts` lists what each action takes and gives back, so the window and the server side can't disagree: neither compiles if they do. `scripts/compile.mts` turns `src` into `app/`, file by file, and that is what runs.

## Safety
- Stopping SSH, closing its port and deleting system folders are refused. Stopping the web proxy needs a typed word.
- Deleted files go to `~/.ground-control-trash` on the server until you empty it.
- Saving a file keeps the old one beside it. Compose and `.env` files are checked by Docker first, and put back if they're wrong.
- Database queries are read only until you allow changes. Restoring a backup makes a copy unless you type the database's name.
- Ask gets no tools. It can only request readings from a short list, secrets are taken out before anything is sent, and what it suggests waits for you to press it.
- No accounts and no analytics. Your servers' names and history stay in the app's folder on your computer.

Found a hole? Please [report it privately](https://github.com/RaksaOC/Ground-Control/security/advisories/new).

## Build
    npm install
    npm start          # run it
    npm test           # tests that never contact a server
    npm run check      # types only
    npm run app        # build the app for this computer into dist/
    npm run dist       # build the installers

`node app/tests/app.js <the built app> <folder>` walks through a finished build and takes pictures. `app/tests/server.js` goes from the first hello to a deploy on a real, throwaway server. GitHub runs both for every pull request, on an Intel Mac, Windows and Ubuntu. `scripts/release.sh` builds every installer on one Apple silicon Mac, with Docker for Linux, and puts them into a draft release. A merge into `main` publishes that draft and the website.

The website is in `web/` (three.js, Lenis): `npm install && npm run build` there puts it into `site/`, together with the demo. The film on its laptop is the app itself on the made-up server, recorded by `web/film.mts`. Its sounds are made in the browser by `web/src/audio/sound.ts`.

## Design
The look is called **Launch**: ink, cream, and a dawn behind a planet (tangerine, amber, sky), with giant type and few words. It shares its colours and type with [Tactile](https://github.com/RaksaOC/Tactile). Four rules:

1. **Your server stays yours.** Nothing installed, nothing listening, nothing left behind.
2. **Say what broke, then how to fix it.** Not a wall of charts.
3. **Every change can be undone,** or asks first.
4. **Nothing you couldn't type.** Each button is a command you know.

## Contributing
`main` is protected: changes arrive through a pull request with one approval, and it can't be force-pushed or deleted. Branch off, open a pull request into `main`, and say which system and server you checked it on.

## Good to know
- Everything you press happens on the real server, with your user's rights. Try the made-up one first.
- Whoever may use Docker can do anything on that server. That is how Docker works, with or without this app.
- It is tested against Ubuntu 24.04. Other Linux systems with bash and systemd should work.
- The app doesn't update itself. New versions are on the releases page.
- Backups are kept on your computer. Keep another copy somewhere else.
- Ground Control is independent. macOS, Windows, Linux, Docker, GitHub and Claude belong to their owners, none of whom made or endorsed it.

## License
[MIT](LICENSE). Fonts and libraries that come with the app are listed in [CREDITS.md](CREDITS.md).
