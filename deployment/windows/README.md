# BharatTraq — Native Windows Server 2022 Deployment Guide

Deploy **BharatTraq** directly on **Windows Server 2022** using Python, FastAPI/Uvicorn, and PostgreSQL for Windows — with **no Docker, Ubuntu, Hyper-V, or internet access required** during plant operation.

---

## 1. Prerequisites on Windows Server 2022
1. **Windows Server 2022** (with Private/Domain network profile active for the plant LAN adapter).
2. **Python 3.11+** (64-bit, added to `PATH`, with pip).
3. **PostgreSQL for Windows** (e.g., PostgreSQL 15 or 16, running as Windows service `postgresql-x64-15` or `16`).
4. *(Optional Offline Python Packages)*: On an internet-connected staging PC, pre-download wheels before moving to an air-gapped plant server:
   ```powershell
   pip download -r requirements.txt -d deployment\windows\wheels
   ```
5. *(Optional Windows Service Wrapper)*: If you want `BharatTraqService` listed under `services.msc`, place `nssm.exe` or `winsw.exe` in `deployment\windows\tools\`. If absent, `install.ps1` automatically configures a native `NT AUTHORITY\SYSTEM` startup service via Windows Task Scheduler (zero external tools required, auto-starts on boot, auto-restarts on failure).

---

## 2. PostgreSQL Dedicated User & Backup Restoration

1. Keep PostgreSQL bound locally (`listen_addresses = 'localhost'` in `postgresql.conf`) — **do not** expose port `5432` to the plant LAN.
2. Create a dedicated application user and empty database (replace `<STRONG_PASSWORD>`):
   ```sql
   CREATE USER bharattraq_app WITH PASSWORD '<STRONG_PASSWORD>';
   CREATE DATABASE bt_sn_db OWNER bharattraq_app;
   ```
3. Copy `deployment\windows\.env.example` to `.env` in the repository root and configure:
   ```dotenv
   APP_ENV=production
   HOST=0.0.0.0
   PORT=8000
   SERVER_IP=192.168.1.10
   DATABASE_URL=postgresql://bharattraq_app:<STRONG_PASSWORD>@127.0.0.1:5432/bt_sn_db
   API_KEY=<GENERATE_RANDOM_SECRET>
   LOG_DIR=logs
   BACKUP_DIR=backups
   L2_IO_DIR=l2_io
   OUTPUT_DIR=output
   ```
4. **Restore an existing PostgreSQL custom-format backup (`bharattraq_backup.dump`)** *before* first service startup:
   ```powershell
   .\deployment\windows\restore-db.ps1 -DumpPath .\bharattraq_backup.dump
   ```
   - Never overwrites an existing populated database without typed confirmation (`RESTORE <db_name>`) and an automatic safety pre-backup.
   - To take a manual/scheduled backup anytime:
     ```powershell
     .\deployment\windows\backup-db.ps1
     ```

---

## 3. Installation & Windows Service Setup

Open **PowerShell as Administrator** in the repository root:

```powershell
# Optional: check Python, PostgreSQL service, .env, port, and DB connectivity
.\deployment\windows\check-environment.ps1

# Install dependencies (add -UseVenv -WheelDir deployment\windows\wheels if completely offline),
# configure Windows Firewall, register BharatTraqService, and start the server:
.\deployment\windows\install.ps1
```

### Lifecycle & Service Commands
```powershell
.\deployment\windows\start.ps1      # Start service & verify /api/v1/health
.\deployment\windows\stop.ps1       # Stop service & free application port
.\deployment\windows\restart.ps1    # Clean restart & health check
.\deployment\windows\uninstall.ps1  # Remove service registration (preserves DB, .env, logs, files)
.\deployment\windows\uninstall.ps1 -RemoveFirewall  # Also remove Windows Firewall rule
```

---

## 4. LAN IP, Port & Windows Firewall Configuration

- `HOST=0.0.0.0` in `.env` allows BharatTraq to listen across the server's LAN NIC on the configured `PORT` (default `8000`; any port e.g. `8080` works by changing `PORT=` in `.env` and re-running `configure-firewall.ps1` + `restart.ps1`).
- **Windows Firewall** (`configure-firewall.ps1`):
  - Creates rule **`BharatTraq-Web-LAN`** allowing inbound TCP on `PORT` for `Private,Domain` profiles and `LocalSubnet` by default.
  - To restrict to a specific LAN CIDR:
    ```powershell
    .\deployment\windows\configure-firewall.ps1 -Port 8000 -RemoteSubnet "192.168.1.0/24"
    ```
  - To remove the firewall rule:
    ```powershell
    .\deployment\windows\configure-firewall.ps1 -Remove
    ```
  - **PostgreSQL port `5432` is NOT opened** by this rule.

---

## 5. Client PC Browser Access (LAN)

1. Identify the Windows Server's static LAN IP (example `192.168.1.10`) and configured port (`8000`).
2. From any authorized computer on the same LAN, open Chrome/Edge/Firefox and navigate to:
   ```text
   http://192.168.1.10:8000
   ```
   *(Replace `192.168.1.10` and `8000` with your server's actual IP and `.env` `PORT`.)*
3. Client computers need **only a web browser and LAN connectivity** — no Python, PostgreSQL, or application install required.

---

## 6. Logs, Health Checks & File Storage

- **Application Logs**: `logs\bharattraq.log` (10 MB rotating x 10 files) and `logs\bharattraq-service.log` (startup pre-checks, port conflicts, DB errors, clean shutdown).
- **Health Endpoint**: `GET /api/v1/health` returns `{"status": "healthy", "database": "connected", ...}` without exposing passwords or `.env` values.
- **Packaging Line & File Storage**:
  - Local persistent paths: `l2_io\`, `output\`, `logs\`, `backups\`.
  - Windows UNC shared folders (`\\FILE-SERVER\BharatTraq_L2`) work natively for `NETWORK_SHARED_FOLDER` lines (ensure the service account or NSSM service Logon user has NTFS/SMB read/write permission to the share if accessing remote UNC paths!).
  - For real SSH/SFTP lines, install `paramiko` (`pip install paramiko`, offline wheel if air-gapped); `l2_communication_service.py` supports it natively when present.
