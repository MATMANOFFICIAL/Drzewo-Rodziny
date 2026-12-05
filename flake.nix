{
  description = "Drzewo Genealogiczne Rodziny Jarząb (Gramps Web customized)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs { inherit system; };

      frontend = pkgs.buildNpmPackage {
        pname = "gramps-web-jarzab";
        version = "26.11.3";
        src = self;
        npmDepsHash = "sha256-Z79tRI2BnvbEIL5kEjRuE0WoyZ+fEj1DLjDHIqzO9Ys=";
        makeCacheWritable = true;
        npmBuildScript = "build";
        installPhase = ''
          runHook preInstall
          cp -r dist $out
          runHook postInstall
        '';
      };

      pythonEnv = pkgs.python3.withPackages (ps: [
        ps.pygobject3
        ps.pycairo
        ps.pyicu
        ps.orjson
        ps.berkeleydb
      ]);

      grampsPythonPath = "${pkgs.gramps}/${pkgs.python3.sitePackages}:${pythonEnv}/${pkgs.python3.sitePackages}";
      grampsGiTypelibPath = pkgs.lib.makeSearchPath "lib/girepository-1.0" [
        pkgs.gtk3.out
        pkgs.pango.out
        pkgs.gdk-pixbuf.out
        pkgs.glib.out
        pkgs.harfbuzz.out
        pkgs.gobject-introspection.out
        pkgs.at-spi2-core.out
      ];
    in
    {
      packages.${system} = {
        inherit frontend;
        default = frontend;
      };

      nixosModules.default = { config, lib, ... }:
        let
          cfg = config.services.familytree;

          grampsConfig = pkgs.writeText "gramps-config.cfg" ''
            import os

            TREE = ${builtins.toJSON cfg.tree}
            SECRET_KEY = os.environ.get("SECRET_KEY") or os.environ.get("GRAMPSWEB_SECRET_KEY", "")
            USER_DB_URI = "sqlite:///${cfg.dataDir}/data/users.sqlite"
            STATIC_PATH = "${frontend}"
            MEDIA_BASE_DIR = ${builtins.toJSON cfg.dataDir}
            BASE_URL = "http://localhost:${toString cfg.port}/"
            SEARCH_INDEX_DB_URI = "sqlite:///${cfg.dataDir}/data/indexdir/search_index.db"
            PROXY_FIX_X_FOR = 1

            # --- AI Assistant Configuration ---
            LLM_MODEL = ${builtins.toJSON cfg.llmModel}
            LLM_ALLOW_WRITE_PROPOSALS = ${if cfg.llmAllowWriteProposals then "True" else "False"}
            LLM_VISION = ${if cfg.llmVision then "True" else "False"}
          '';

          startScript = pkgs.writeShellScript "familytree-start" ''
            set -euo pipefail

            mkdir -p "${cfg.dataDir}/data" "${cfg.dataDir}/media" "${cfg.dataDir}/.local/share/gramps/gramps60/plugins"

            ln -sfn "${self}/backend/gramps-plugins/degreesofseparation.gpr.py" \
              "${cfg.dataDir}/.local/share/gramps/gramps60/plugins/degreesofseparation.gpr.py"
            ln -sfn "${self}/backend/gramps-plugins/degreesofseparation.py" \
              "${cfg.dataDir}/.local/share/gramps/gramps60/plugins/degreesofseparation.py"

            if [ ! -x "${cfg.dataDir}/venv/bin/python3" ]; then
              "${pkgs.python3}/bin/python3" -m venv "${cfg.dataDir}/venv"
              "${cfg.dataDir}/venv/bin/python3" -m pip install --no-cache-dir \
                "gramps-webapi==3.26.0" "waitress" "pydantic-ai-slim[google]"
            fi

            SITE_PACKAGES="$("${cfg.dataDir}/venv/bin/python3" -c 'import site; print(site.getsitepackages()[0])')"
            PATCH_FILE="${self}/backend/patches/gramps-webapi-3.26.0.patch"
            if "${pkgs.patch}/bin/patch" -d "$SITE_PACKAGES" -p1 --dry-run -N -s < "$PATCH_FILE" >/dev/null 2>&1; then
              "${pkgs.patch}/bin/patch" -d "$SITE_PACKAGES" -p1 -N < "$PATCH_FILE"
            fi

            export PATH="${pythonEnv}/bin:${pkgs.graphviz}/bin:${pkgs.ghostscript}/bin:$PATH"
            export PYTHONPATH="${self}/backend:${grampsPythonPath}:''${PYTHONPATH:-}"
            export GI_TYPELIB_PATH="${grampsGiTypelibPath}:''${GI_TYPELIB_PATH:-}"
            export GRAMPSWEB_CONFIG="${grampsConfig}"
            export VISITORS_DB_PATH="${cfg.dataDir}/data/visitors.sqlite"
            export USERS_DB_PATH="${cfg.dataDir}/data/users.sqlite"

            exec "${cfg.dataDir}/venv/bin/python3" -m gramps_webapi \
              --config "${grampsConfig}" \
              run --host 127.0.0.1 --port "${toString cfg.port}" --use-wsgi
          '';
        in
        {
          options.services.familytree = {
            enable = lib.mkEnableOption "Drzewo Genealogiczne Rodziny Jarząb (Gramps Web)";

            dataDir = lib.mkOption {
              type = lib.types.str;
              default = "/srv/data/private/familytree";
              description = "Directory for family tree databases, media, and state.";
            };

            user = lib.mkOption {
              type = lib.types.str;
              default = "familytree";
              description = "System user running the service.";
            };

            group = lib.mkOption {
              type = lib.types.str;
              default = "familytree";
              description = "System group running the service.";
            };

            port = lib.mkOption {
              type = lib.types.port;
              default = 5050;
              description = "Internal HTTP port for Gramps Web API.";
            };

            domain = lib.mkOption {
              type = lib.types.str;
              default = "rodzina.jarzab.net.pl";
              description = "Nginx virtual host domain.";
            };

            enableNginx = lib.mkOption {
              type = lib.types.bool;
              default = true;
              description = "Whether to configure Nginx reverse proxy with ACME SSL.";
            };

            tree = lib.mkOption {
              type = lib.types.str;
              default = "Rod_Jarzabow";
              description = "Gramps tree name.";
            };

            envFile = lib.mkOption {
              type = lib.types.nullOr lib.types.path;
              default = null;
              description = "Path to environment file containing SECRET_KEY and API keys.";
            };

            llmModel = lib.mkOption {
              type = lib.types.str;
              default = "google:gemini-3.1-flash-lite-preview";
              description = "LLM model identifier for Gramps Web AI assistant.";
            };

            llmAllowWriteProposals = lib.mkOption {
              type = lib.types.bool;
              default = true;
              description = "Whether AI assistant may propose edits.";
            };

            llmVision = lib.mkOption {
              type = lib.types.bool;
              default = true;
              description = "Whether AI assistant vision features are enabled.";
            };
          };

          config = lib.mkIf cfg.enable {
            users.groups.${cfg.group} = { };

            users.users.${cfg.user} = {
              isSystemUser = true;
              group = cfg.group;
              home = cfg.dataDir;
              createHome = true;
              description = "Gramps Web service user";
            };

            users.users.nginx.extraGroups = lib.mkIf cfg.enableNginx [ cfg.group ];

            systemd.tmpfiles.rules = [
              "d ${cfg.dataDir} 0750 ${cfg.user} ${cfg.group} -"
              "d ${cfg.dataDir}/data 0750 ${cfg.user} ${cfg.group} -"
              "d ${cfg.dataDir}/media 0750 ${cfg.user} ${cfg.group} -"
            ];

            systemd.services.familytreewebsite = {
              description = "Drzewo Genealogiczne Rodziny Jarząb";
              wantedBy = [ "multi-user.target" ];
              after = [ "network.target" ];
              serviceConfig = {
                Type = "simple";
                User = cfg.user;
                Group = cfg.group;
                WorkingDirectory = cfg.dataDir;
                ExecStart = "${startScript}";
                Restart = "always";
                RestartSec = "10s";
                Environment = [
                  "HOME=${cfg.dataDir}"
                ];
                EnvironmentFile = lib.mkIf (cfg.envFile != null) cfg.envFile;

                # Sandboxing & OPSEC Hardening
                ProtectHome = true;
                ProtectSystem = "strict";
                ReadWritePaths = [
                  cfg.dataDir
                  "/tmp"
                ];
                PrivateTmp = true;
                NoNewPrivileges = true;
                ProtectKernelTunables = true;
                ProtectControlGroups = true;
                RestrictRealtime = true;
                RestrictSUIDSGID = true;
              };
            };

            services.nginx.virtualHosts.${cfg.domain} = lib.mkIf cfg.enableNginx {
              enableACME = true;
              forceSSL = true;
              locations."/media/" = {
                alias = "${cfg.dataDir}/media/";
              };
              locations."/" = {
                proxyPass = "http://127.0.0.1:${toString cfg.port}";
                proxyWebsockets = true;
                recommendedProxySettings = true;
                extraConfig = ''
                  proxy_read_timeout 600s;
                  proxy_send_timeout 600s;
                '';
              };
            };

            security.acme.acceptTerms = lib.mkIf cfg.enableNginx true;
          };
        };
    };
}
