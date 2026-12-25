# M1: тесты, сборки, проверка

Нужны установленные Unity 6000.3.30f1 (Windows и Web Build Support), Node 22+, Chrome или Edge. Скрипты ничего не устанавливают. Одновременно с открытым редактором не запускать.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\v4\m1\unity.ps1 -Tests EditMode -Log edit
powershell -ExecutionPolicy Bypass -File scripts\v4\m1\unity.ps1 -Tests PlayMode -Log play
powershell -ExecutionPolicy Bypass -File scripts\v4\m1\unity.ps1 -Method Strigal.EditorTools.FarmBuilder.Build -Log farm
powershell -ExecutionPolicy Bypass -File scripts\v4\m1\build.ps1 -Target win
powershell -ExecutionPolicy Bypass -File scripts\v4\m1\build.ps1 -Target web
node scripts\v4\m1\web_check.js <папка сборки>\web <папка отчёта> headed chrome
```

- Сборки: `D:\games\sheep_shaver\builds\m2\<дата-время>` с `manifest.txt`. Старые не удаляются.
- Меньше 4 ГБ на C: — `unity.ps1` останавливается с кодом 3.
- `build.ps1 -Target win` сам запускает игру с `-strigalSmoke`, снимает пять видов и выходит.
- `web_check.js` вводит клики и клавиши через DevTools в отдельном временном профиле и удаляет его. Режимы `headless` и `headed`, браузеры `chrome` и `edge`.
- Поиграть в Web вручную: `node scripts\v4\smoke\serve.js <папка сборки>\web 8099` и открыть `http://127.0.0.1:8099/`.
- Полные логи в Git не класть: в них имя компьютера, IP и сведения о лицензии.

С M2 сборки и логи по умолчанию идут в `builds\m2`, а Windows-проверка дополнительно запускает бота на полный цикл (около 4 минут, окно не закрывать). Цикл в Web, около 5 минут в окне и дольше без окна:

```powershell
node scripts\v4\m2\web_cycle.js <папка сборки>\web <папка отчёта> headed chrome
```
