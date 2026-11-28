# 爸爸訂單統計系統

可公開部署到 GitHub Pages 的訂單網站，使用 Supabase 共用資料庫與安全登入。

預定公開網址：<https://egg061714.github.io/dad-order-system/>

## 功能

- 公開訂單頁：填寫客戶資料與品項數量，跨裝置共用資料
- 6,000／7,000 元套餐快捷鍵：一鍵帶入整套菜色，之後仍可微調
- 管理者帳號密碼登入（Supabase Auth，不在前端保存密碼）
- 申請成為管理者、待審核／已核准／未通過狀態
- 已核准管理者可核准或拒絕其他申請
- 品項新增、改名、啟用、停用、刪除
- 套餐後台：每道菜只建立一次，再分別填入兩種套餐的數量
- 訂單紀錄、品項統計、單筆刪除與全部清除
- Supabase Row Level Security：只有已核准管理者可讀取客戶電話、地址與訂單

## 1. 建立 Supabase 後端

1. 到 [Supabase](https://supabase.com/dashboard) 建立專案。
2. 開啟 **SQL Editor**，貼上並執行 [`supabase-schema.sql`](./supabase-schema.sql) 全部內容。
3. 到 **Project Settings → API** 複製 Project URL 與 Publishable key。
4. 編輯 [`config.js`](./config.js)：

   ```js
   window.APP_CONFIG = {
     supabaseUrl: "https://你的專案.supabase.co",
     supabasePublishableKey: "你的 publishable key"
   };
   ```

   Publishable/anon key 是設計給公開前端使用的金鑰，資料仍由 RLS 保護。不要放入 `service_role` key 或資料庫密碼。

5. 在 **Authentication → URL Configuration**：
   - Site URL 填 GitHub Pages 網址，例如 `https://帳號.github.io/dad-order-system/`
   - Redirect URLs 加入 `https://帳號.github.io/dad-order-system/admin.html`

## 2. 設定首位管理者

1. 先在 `admin.html` 的「申請成為管理者」建立帳號並完成信箱驗證。
2. 回到 Supabase **SQL Editor** 執行（換成自己的信箱）：

   ```sql
   update public.admin_profiles
   set status = 'approved', reviewed_at = now()
   where email = 'your-admin@example.com';
   ```

3. 重新登入後即可審核其他管理者申請。

## 已上線專案新增套餐功能

若資料庫已執行過舊版結構，請在 Supabase **SQL Editor** 執行
[`supabase-package-presets-migration.sql`](./supabase-package-presets-migration.sql) 一次。
執行後到管理後台的「套餐內容設定」，同一列菜色分別填入 6,000 與 7,000 元套餐數量；`0` 代表不包含。

## 3. 本機預覽

在專案資料夾執行：

```powershell
npx serve .
```

再開啟終端顯示的本機網址。不要直接雙擊 HTML，以免瀏覽器限制登入轉址。

## 4. GitHub Pages 部署

1. 建立 GitHub Repository，例如 `dad-order-system`。
2. 將本資料夾提交並推送到 `main` 分支。
3. GitHub → **Settings → Pages**。
4. **Source** 選 `Deploy from a branch`。
5. Branch 選 `main`，資料夾選 `/ (root)`，儲存。

部署完成後，公開頁面通常是 `https://你的帳號.github.io/dad-order-system/`。

## 安全提醒

- 管理者密碼由 Supabase Auth 雜湊保存，不會寫進 GitHub。
- `config.js` 只能使用 Publishable/anon key，絕不可使用 `service_role` key。
- 客戶電話與地址屬個人資料；只授權真正需要的人擔任管理者。
- 正式公開後建議在 Supabase Auth 開啟 CAPTCHA、調整寄信速率限制並定期備份。
