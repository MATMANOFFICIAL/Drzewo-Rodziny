{ pkgs, source }:

let
  ps = pkgs.python3Packages;

  fetchWheel = { url, hash }:
    pkgs.fetchurl { inherit url hash; };

  pluginSource = builtins.path {
    path = "${source}/backend/gramps-plugins";
    name = "familytree-gramps-plugins";
  };

  webapiPatch = builtins.path {
    path = "${source}/backend/patches/gramps-webapi-3.26.0.patch";
    name = "gramps-webapi-3.26.0.patch";
  };

  grampsWithPlugins = pkgs.gramps.overrideAttrs (old: {
    postInstall = (old.postInstall or "") + ''
      pluginDir="$out/${pkgs.python3.sitePackages}/gramps/plugins/degreesofseparation"
      mkdir -p "$pluginDir"
      cp ${pluginSource}/degreesofseparation.gpr.py "$pluginDir/"
      cp ${pluginSource}/degreesofseparation.py "$pluginDir/"
    '';
  });

  grampsObjectQueryLanguage = ps.buildPythonPackage {
    pname = "gramps-object-query-language";
    version = "0.5.23";
    format = "wheel";
    src = fetchWheel {
      url = "https://files.pythonhosted.org/packages/6b/3e/8db28cffbc5e6b7bbbd7bacbb6408c148a3bae5c94fa11ccf8e596a8eeaf/gramps_object_query_language-0.5.23-py3-none-any.whl";
      hash = "sha256-AWJE+J5YV6gxhFRvgH7SHYNleviP2fhSV31RBVJA0Fw=";
    };
    dependencies = [ grampsWithPlugins ];
    doCheck = false;
  };

  yclade = ps.buildPythonPackage {
    pname = "yclade";
    version = "0.7.1";
    format = "wheel";
    src = fetchWheel {
      url = "https://files.pythonhosted.org/packages/7a/b3/e0dfca3acfe2bda73bef6d4167b817029abe034bfc9bfffad79d3cb93487/yclade-0.7.1-py3-none-any.whl";
      hash = "sha256-+RdN3mDV30oegkTDTrR8sZvPS6XRT0rQ7eOCuxyCIRg=";
    };
    dependencies = with ps; [ networkx platformdirs ];
    doCheck = false;
  };

  gedcom7 = ps.buildPythonPackage {
    pname = "gedcom7";
    version = "1.4.0";
    format = "wheel";
    src = fetchWheel {
      url = "https://files.pythonhosted.org/packages/52/c3/5a0e2c955d211ad92e5146dcefc6557fc079c7c3db187e52f3cdae0037b1/gedcom7-1.4.0-py3-none-any.whl";
      hash = "sha256-sJcELvpO7XFQ2rgetiLtHQP6mzuxWLOBJdu3V+21oiI=";
    };
    doCheck = false;
  };

  grampsGedcom7 = ps.buildPythonPackage {
    pname = "gramps-gedcom7";
    version = "0.6.0";
    format = "wheel";
    src = fetchWheel {
      url = "https://files.pythonhosted.org/packages/3c/bb/35b97a5fd873f8b3c713a79fe45ff734fea686a4d7acf221bc86a806196b/gramps_gedcom7-0.6.0-py3-none-any.whl";
      hash = "sha256-kbY/PetqOaJvk1Rt06z+q77tJFoFxKbOzOAZ8M/zxKk=";
    };
    dependencies = with ps; [ click gedcom7 ];
    doCheck = false;
  };

  flaskSmorest = ps.buildPythonPackage {
    pname = "flask-smorest";
    version = "0.47.0";
    format = "wheel";
    src = fetchWheel {
      url = "https://files.pythonhosted.org/packages/4e/19/53cc4e4d4a3d61362053acd359a425f3e9f2c792698dd4dbb5f5441b5f97/flask_smorest-0.47.0-py3-none-any.whl";
      hash = "sha256-kynYaX+HEOpkRum3h2pPWK8tvAIRbRDrrG8kp8Dr3qk=";
    };
    dependencies = with ps; [ apispec flask marshmallow webargs werkzeug ];
    doCheck = false;
  };

  pywebpush = ps.buildPythonPackage {
    pname = "pywebpush";
    version = "2.5.0";
    format = "wheel";
    src = fetchWheel {
      url = "https://files.pythonhosted.org/packages/65/fc/32c8902ce796e8b21c229fa50478fd70e2be2fe7c3ac2259771cf1d5aa07/pywebpush-2.5.0-py3-none-any.whl";
      hash = "sha256-tfXUUCQiOgTnP+F/eo5iVA81u8xitJ5k0KEID/LcJvI=";
    };
    dependencies = with ps; [ aiohttp cryptography http-ece requests py-vapid ];
    doCheck = false;
  };

  grampsWebapi = ps.buildPythonPackage {
    pname = "gramps-webapi";
    version = "3.26.0";
    pyproject = true;
    src = pkgs.fetchurl {
      url = "https://files.pythonhosted.org/packages/eb/73/bc9e1f433dca4e3a90af17231c936d70274afcc925ff8a207532172efd15/gramps_webapi-3.26.0.tar.gz";
      hash = "sha256-k4DCT4e6cUQDKnxNQ1239VsuVW5LBy526uSTE/EYrxc=";
    };
    build-system = with ps; [ setuptools setuptools-scm wheel ];
    patches = [ webapiPatch ];
    pythonRemoveDeps = [ "gramps" ];
    pythonRelaxDeps = [ "pygobject" ];
    dependencies = with ps; [
      grampsWithPlugins
      pygobject3
      orjson
      click
      flask
      flask-caching
      flask-compress
      flask-cors
      flask-jwt-extended
      flask-limiter
      limits
      flask-sqlalchemy
      marshmallow
      waitress
      webargs
      sqlalchemy
      pdf2image
      pillow
      bleach
      cssselect2
      tinycss2
      jsonschema
      ffmpeg-python
      boto3
      alembic
      celery
      redis
      unidecode
      pytesseract
      grampsObjectQueryLanguage
      psycopg2-binary
      requests
      yclade
      authlib
      grampsGedcom7
      flaskSmorest
      typing-extensions
      pywebpush
      cryptography
      py-vapid
    ];
    pythonImportsCheck = [ "gramps_webapi" ];
    doCheck = false;
  };

  pythonEnv = pkgs.python3.withPackages (ps: [
    grampsWebapi
    ps.pygobject3
    ps.pycairo
    ps.pyicu
    ps.orjson
    ps.berkeleydb
  ]);

  grampsPythonPath = "${grampsWithPlugins}/${pkgs.python3.sitePackages}:${pythonEnv}/${pkgs.python3.sitePackages}";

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
  inherit pythonEnv grampsPythonPath grampsGiTypelibPath grampsWebapi grampsWithPlugins;
}
