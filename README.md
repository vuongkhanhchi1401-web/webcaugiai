# MAZE QUEST (Snake Edition) — Demo & Thuyết trình Thuật toán Giải Mê Cung

Phiên bản mở rộng của **MAZE QUEST** (trực quan hóa & so sánh **BFS**, **DFS `std::stack`**, **A\* Manhattan** + `validatePath()` trên 20 bộ dữ liệu chuẩn trong `data/`), bổ sung chế độ **Tự chơi kiểu Rắn Săn Mồi** tự động chạy liên tục theo hướng điều khiển.

- **Demo trực tiếp (GitHub Pages):** https://vuongkhanhchi1401-web.github.io/webcaugiai/

## Điểm nổi bật của bản Snake Edition
- **Tự chơi (Rắn):** Dùng `W A S D`, phím mũi tên hoặc D-Pad để rẽ — rắn tự động chạy liên tục theo hướng hiện tại với thân rắn phân đốt phát sáng, bộ đệm rẽ góc 2 bước mượt mà, 3 tốc độ (`Chậm`, `Vừa`, `Nhanh`), phím `Space` tạm dừng/chạy tiếp, và chế độ so sánh trực tiếp với đường ngắn nhất của A\*.
- **Đua cả 3 AI toàn màn hình:** So sánh trực tiếp 3 bản đồ BFS · DFS · A\* phóng to ngang màn hình với huy chương thứ hạng và số ô khảo sát theo thời gian thực.
- **Cơ chế & Kiểm lỗi · Đua 4 hướng DFS · Benchmark C++17 (`13/13` chuẩn `expected.csv`):** Giữ nguyên toàn bộ số liệu đã đối chiếu 100% với chương trình C++17.
