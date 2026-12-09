# ���̹����� ����� ���纻

����: https://naiveinvestment.github.io/cybersecurity-monitor/

���� �ҽ�: https://github.com/NaiveInvestment/cybersecurity-monitor

���� Ŀ��: `20858e269583916d9e518b191dd18e67a2a4d54d`

���� ���� ���⹰: GitHub Actions artifact `16231630131`, ���� �ð� 2026-12-09 08:36 KST.

## ���� ����

- `site-snapshot.zip`: ������ ���� ���� ���� 140���� �����մϴ�. ���� �� `dist/`�� Ǯ��, ����, ���ں���, ����, ���� ����, �ֿ� �̺�Ʈ, ���ü��, ����溸 ȭ���� �����մϴ�.
- `public/`, `src/`, `data/`, `test/`: �ش� Ŀ���� ���� �ڵ�� ���� ������.
- `.github/workflows/pages.yml`: main�� Ǫ���ϰų� ���� �����ϸ� GitHub Pages�� �����մϴ�. 3�ð����� ���� ������ ȭ��� ������ ������ �����մϴ�.
- `scripts/sync-public-site.mjs`: ���� ���� ���ϸ� ������, ���� ���� �� ���Ե� �������� �����մϴ�.
- `reference-workflows/`, `UPSTREAM_README.md`: ������ ���� ���������� ������ �����߽��ϴ�.

## ������ ����

���� ȭ���� ���� �ü����������繫 ������ ������ ������ ���纻�Դϴ�. �������� Ű�� �ǽð� �����̳� ConsenDB �̿���� ���� ���� �ƴմϴ�. ���� ����� ���� �߰谡 �ߴܵǸ� �ǽð� ǥ�õ� ������ ������, �������� ���ؽð��� ȭ�鿡 ǥ�õ˴ϴ�. �������� ����� �����̳� Ű�� �������� �ʽ��ϴ�.

## GitHub Pages ����

1. �� ���ϵ��� ������ GitHub ����� main �귣ġ�� �ø��ϴ�.
2. ����� Settings �� Pages �� Build and deployment �� Source���� **GitHub Actions**�� �����մϴ�.
3. Actions �� **Publish cybersecurity monitor**�� �����մϴ�.
4. �Ϸ�Ǹ� `https://<GitHub����>.github.io/<����Ҹ�>/`���� �����ϴ�.

## ���� �̸������ �˻�

```text
python -m zipfile -e site-snapshot.zip dist
python -m http.server 8869 --bind 127.0.0.1 --directory dist
node scripts/verify-site.mjs dist --public
node --test
```

���������� http://127.0.0.1:8869/ �� �����մϴ�.

Ȯ�� ���: ���� 36����, �ؿ� 36����, ī�� 34��, ���� ������ 3,000���� ���ռ� �˻縦 ����߽��ϴ�. ���� ���� �׽�Ʈ�� 179�� �� 177���� ����߰�, ���� ��Ʈ��ũ�� ����ϴ� 2���� �۾� ȯ���� ���� ����(EACCES)���� ������ �Ϸ���� �ʾҽ��ϴ�.

���� �귣���� ���� ǥ�ø� �����߽��ϴ�. ���� �ڵ��� �Ǹ��� �������ڿ��� �ֽ��ϴ�.
