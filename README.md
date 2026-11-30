# NovelBook — Web Đọc Truyện Trực Tiếp (Hugging Face Bucket Backend)

Web đọc truyện full-stack kết nối trực tiếp với kho lưu trữ Hugging Face Storage Bucket [`uri410/NovelBook_KhoTruyen`](https://huggingface.co/buckets/uri410/NovelBook_KhoTruyen).

## Kiến trúc

- **Backend (`server/`)**: Node.js + Express 5 + cache đĩa/bộ nhớ (`.cache/`)
  - Tự động đồng bộ mục lục (`info.json`), ảnh bìa (`cover.png`), và fallback danh sách chương qua Hugging Face Bucket `/tree` API (kể cả truyện >1.000 chương hoặc chưa có `info.json`).
  - Proxy ảnh bìa & nội dung chương `.txt` trực tiếp từ bucket (vượt giới hạn CORS, cache LRU + ổ đĩa giúp lật chương tức thì).
  - Lưu tủ truyện, lịch sử đọc, và cấu hình giao diện theo phiên đọc (`X-Reader-Id`) tại `.cache/library.json`.
- **Frontend (`src/`)**: React 19 + TypeScript + Vite + Tailwind CSS v4
  - Tìm kiếm không dấu, lọc theo trạng thái (`Hoàn Thành` / `Đang Ra`), ngôn ngữ (`Tiếng Việt` / `Raw Trung`), ảnh bìa, và hashtag thể loại.
  - Bìa sách `cover.png` thật + bìa nghệ thuật tự sinh cho truyện chưa có ảnh bìa.
  - Trình đọc truyện 4 giao diện màu (`Giấy Trắng`, `Giấy Ngà`, `Xanh Dịu Mắt`, `Ban Đêm`), tùy chỉnh font, cỡ chữ, giãn dòng, khung đọc, mục lục trượt, phím tắt `←`/`→`, và tải trước chương tiếp theo.

## Chạy ứng dụng

```bash
npm install
npm run build
npm start
```

Mở trình duyệt tại `http://localhost:3000`.

### Biến môi trường tùy chọn

- `PORT` (mặc định `3000`)
- `HF_BUCKET_ID` (mặc định `uri410/NovelBook_KhoTruyen`)
- `HF_TOKEN` (tùy chọn nếu dùng bucket private)
- `SYNC_INTERVAL_MS` (mặc định `300000` — 5 phút)
