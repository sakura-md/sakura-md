# セキュリティポリシー / Security policy

## 脆弱性の報告 / Reporting a vulnerability

脆弱性を見つけた場合は、公開の Issue ではなく、GitHub の
[非公開の脆弱性報告](https://github.com/tommykey0925/sakura-md/security/advisories/new) から報告してください。

Please report vulnerabilities privately through
[GitHub private vulnerability reporting](https://github.com/tommykey0925/sakura-md/security/advisories/new),
not in a public issue.

## 対象 / Supported versions

最新のリリースのみ修正します。 / Only the latest release receives fixes.

## 配布物の確認 / Verifying downloads

リリースの zip は GitHub Actions でビルドされ、ビルド来歴の証明（attestation）が付いています。
Release zips are built by GitHub Actions with a build provenance attestation:

```sh
gh attestation verify sakura-md-<version>.zip --repo tommykey0925/sakura-md
```
