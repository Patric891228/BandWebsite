# 樂團演出歌單

一個簡單的樂團演出歌單網站。使用者可以瀏覽演出場次，查看每場演出的歌曲與 YouTube 影片縮圖。

## 使用方式

直接用瀏覽器開啟 `index.html` 即可。網站會從 Google Apps Script 端點載入演出與歌曲資料；需要網路連線才能取得資料。

## 專案檔案

- `index.html`：網站頁面結構
- `style.css`：頁面樣式
- `script.js`：載入資料、顯示演出與歌曲
- `admin.html`、`admin.css`、`admin.js`：歌單後台，需要用私下保存的後台網址開啟
- `apps-script/Code.gs`：試算表端的程式，負責提供資料與接收後台的修改

## 後台設定

1. 開啟試算表的「擴充功能 > Apps Script」，把內容換成 `apps-script/Code.gs`。
2. 執行 `setup`。它會備份歌單、加上「演出影片」欄，並在執行紀錄印出後台網址。
3. 在「部署 > 管理部署作業」編輯現有部署，版本選「新版本」。

後台網址 `#` 後面的密鑰只存在 Apps Script 的指令碼屬性，不可以寫進這個公開的儲存庫。網址外流時執行 `resetAdminLink` 換一組。

## 使用技術

- HTML、CSS、原生 JavaScript
- Tailwind CSS 的重置樣式與少量工具類別（已放在 `style.css`，不需外部載入）
- Google Apps Script 資料來源
