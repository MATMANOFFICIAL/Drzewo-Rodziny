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

      backend = import ./nix/backend.nix { inherit pkgs; source = self; };
    in
    {
      packages.${system} = {
        inherit frontend;
        backend = backend.pythonEnv;
        default = frontend;
      };

      checks.${system}.backend-tests = pkgs.runCommand "familytree-backend-tests" {
        nativeBuildInputs = [ backend.pythonEnv ];
      } ''
        export HOME="$TMPDIR"
        export PYTHONPATH="${self}/backend:${backend.grampsPythonPath}"
        export GI_TYPELIB_PATH="${backend.grampsGiTypelibPath}"
        python -m unittest discover --start-directory ${self}/backend/tests
        touch "$out"
      '';

      nixosModules.default = { config, lib, ... }:
        let
          cfg = config.services.familytree;
          homeDir = "/var/lib/${cfg.user}";

          grampsConfig = pkgs.writeText "gramps-config.cfg" ''
            import os

            TREE = ${builtins.toJSON cfg.tree}
            credential_dir = os.environ.get("CREDENTIALS_DIRECTORY")
            if not credential_dir:
                raise RuntimeError("The familytree systemd credential directory is unavailable")
            with open(os.path.join(credential_dir, "secret-key"), encoding="utf-8") as secret_file:
                SECRET_KEY = secret_file.read().strip()
            if not SECRET_KEY:
                raise ValueError("The familytree SECRET_KEY credential must not be empty")
            USER_DB_URI = "sqlite:///${cfg.dataDir}/data/users.sqlite"
            STATIC_PATH = "${frontend}"
            MEDIA_BASE_DIR = ${builtins.toJSON cfg.dataDir}
            BASE_URL = ${builtins.toJSON cfg.baseUrl}
            SEARCH_INDEX_DB_URI = "sqlite:///${cfg.dataDir}/data/indexdir/search_index.db"
            PROXY_FIX_X_FOR = 1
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

            baseUrl = lib.mkOption {
              type = lib.types.str;
              default =
                if cfg.enableNginx then
                  "https://${cfg.domain}/"
                else
                  "http://127.0.0.1:${toString cfg.port}/";
              description = "Public base URL used by Gramps Web; set this when TLS or proxying is external.";
            };

            trustedProxyCidrs = lib.mkOption {
              type = lib.types.listOf lib.types.str;
              default = [ "127.0.0.1/32" "::1/128" ];
              description = "CIDR ranges allowed to supply X-Forwarded-For addresses.";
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

            secretKeyFile = lib.mkOption {
              type = lib.types.str;
              description = "Absolute path to a stable, non-empty secret key file outside the Nix store.";
            };
          };

          config = lib.mkIf cfg.enable {
            assertions = [
              {
                assertion =
                  lib.hasPrefix "/" cfg.secretKeyFile
                  && !(lib.hasPrefix "${builtins.storeDir}/" cfg.secretKeyFile);
                message = "services.familytree.secretKeyFile must be an absolute path outside the Nix store.";
              }
            ];

            users.groups.${cfg.group} = { };

            users.users.${cfg.user} = {
              isSystemUser = true;
              group = cfg.group;
              home = homeDir;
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
                StateDirectory = cfg.user;
                StateDirectoryMode = "0750";
                WorkingDirectory = cfg.dataDir;
                ExecStart = "${backend.pythonEnv}/bin/python -m gramps_webapi --config ${grampsConfig} run --host 127.0.0.1 --port ${toString cfg.port} --use-wsgi";
                Restart = "always";
                RestartSec = "10s";
                LoadCredential = [ "secret-key:${cfg.secretKeyFile}" ];
                Environment = [
                  "HOME=${homeDir}"
                  "PYTHONPATH=${self}/backend:${backend.grampsPythonPath}"
                  "GI_TYPELIB_PATH=${backend.grampsGiTypelibPath}"
                  "GRAMPSWEB_CONFIG=${grampsConfig}"
                  "VISITORS_DB_PATH=${cfg.dataDir}/data/visitors.sqlite"
                  "USERS_DB_PATH=${cfg.dataDir}/data/users.sqlite"
                  "TRUSTED_PROXY_CIDRS=${lib.concatStringsSep "," cfg.trustedProxyCidrs}"
                ];

                # Sandboxing & OPSEC Hardening
                ProtectHome = true;
                ProtectSystem = "strict";
                ReadWritePaths = [
                  cfg.dataDir
                  homeDir
                  "/tmp"
                ];
                PrivateTmp = true;
                NoNewPrivileges = true;
                ProtectKernelTunables = true;
                ProtectControlGroups = true;
                RestrictRealtime = true;
                RestrictSUIDSGID = true;
              };
              path = [ pkgs.graphviz pkgs.ghostscript ];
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
