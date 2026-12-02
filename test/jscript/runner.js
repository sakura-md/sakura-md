// JScript side of the differential test (plain ECMAScript 3, not bundled). Expects the globals
// SAKURA_MD_TEST (the bundled harness), CASES ([id, kind, input, expected], ...) and
// RESULT_FILE. Writes one UTF-16 line per case: id TAB PASS|FAIL|ERR TAB detail, then the
// engine identity, a probe of known engine deviations, and END.
(function () {
  function escape(value) {
    var s = String(value);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '\\') out += '\\\\';
      else if (c === '\n') out += '\\n';
      else if (c === '\r') out += '\\r';
      else if (c === '\t') out += '\\t';
      else out += c;
    }
    return out;
  }
  var fso = new ActiveXObject('Scripting.FileSystemObject');
  var file = fso.CreateTextFile(RESULT_FILE, true, true);
  var start = new Date().getTime();
  for (var i = 0; i < CASES.length; i++) {
    var c = CASES[i];
    var status;
    var detail = '';
    try {
      var actual = SAKURA_MD_TEST.run(c[1], c[2]);
      status = actual === c[3] ? 'PASS' : 'FAIL';
      if (status === 'FAIL') detail = escape(actual);
    } catch (e) {
      status = 'ERR';
      detail = escape((e.name || 'Error') + ': ' + (e.message || e.description || e));
    }
    file.WriteLine(c[0] + '\t' + status + '\t' + detail);
  }
  file.WriteLine('TIME\t' + (new Date().getTime() - start));
  file.WriteLine(
    'ENGINE\t' +
      ScriptEngine() +
      ' ' +
      ScriptEngineMajorVersion() +
      '.' +
      ScriptEngineMinorVersion() +
      '.' +
      ScriptEngineBuildVersion()
  );
  // U+00DF LATIN SMALL LETTER SHARP S; SpecialCasing.txt upper-cases it to "SS".
  file.WriteLine('PROBE\tsharp-s-uppercase\t' + escape(String.fromCharCode(0xdf).toUpperCase()));
  file.WriteLine('END');
  file.Close();
})();
