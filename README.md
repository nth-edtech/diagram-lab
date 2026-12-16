# diagram-lab

## Mục tiêu nghiên cứu

Tìm hiểu và thử nghiệm các cách dựng hình phục vụ bài giảng và bài tập toán, vật lý.

- **Toán:** Dựng hình hình học theo các ràng buộc như song song, vuông góc và tiếp tuyến. Khảo sát cách cập nhật hình khi kéo các điểm và cách biểu diễn đồ thị hàm số.
- **Vật lý:** Vẽ vectơ, sơ đồ lực và đường truyền tia sáng. Khảo sát cách cập nhật hình khi thay đổi vị trí, góc hoặc độ lớn.

Các thử nghiệm tập trung vào độ chính xác của hình và khả năng chỉnh sửa theo dữ kiện của bài toán.

## Chạy local

Cần Node.js 22.12 trở lên và Corepack. Ứng dụng dùng Vite, React, TypeScript và JSXGraph.

```sh
corepack yarn install
corepack yarn dev
```

Mở [http://localhost:5180](http://localhost:5180).

- **Tự vẽ** có công cụ **Điểm** để tạo điểm bằng cách nhấp đúp hoặc chạm hai lần vào vùng vẽ. Chọn điểm đầu, rồi giữ **Shift** để hiện nét xem trước theo con trỏ. Mỗi lần nhấp chuột trái khi đang giữ **Shift** sẽ chốt một đoạn và dùng đầu mút vừa chốt làm điểm đầu tiếp theo. Thả **Shift** để hủy nét xem trước, các đoạn đã chốt vẫn được giữ. **Ctrl+Z** hoàn tác đoạn vừa chốt. Nếu vẫn giữ **Shift**, nét xem trước quay về đầu mút trước đó để vẽ tiếp. Cũng có thể nhấp chuột phải thường hoặc chạm vào điểm rồi chọn **Kéo thành đoạn thẳng**. Kéo hoặc bấm điểm cuối. Nếu điểm cuối đã có, đoạn thẳng dùng chung điểm đó. Khi rê sát một đoạn có sẵn, đầu mút xem trước bám theo vị trí con trỏ trên đoạn. Nếu rê gần trung điểm, chân vuông góc hoặc chỗ phân giác trong cắt đoạn, nét xem trước bắt vào vị trí đó và hiện nhãn. Phân giác cần hai đoạn gặp nhau ở điểm đầu. Rê lên đoạn để hiện đường thẳng mờ. Rê dọc đường mờ qua đầu mút rồi nhấp đúp để thêm điểm thẳng hàng, hoặc nhấp một lần để chốt đầu mút khi đang vẽ đoạn. Nếu đường mờ cắt một đường khác, rê gần chỗ cắt để bắt giao điểm. Điểm đã chốt cập nhật theo cả hai đường. Chọn đoạn để mở danh sách **Đoạn trên đường thẳng**. Ba điểm A, B, C cho ba đoạn AB, AC và BC. Chọn **Cho điểm trượt** để bật trượt độc lập cho đường chỉ có hai đầu mút. Các điểm trượt độc lập trên cùng đường, kể cả khi đổi thứ tự. Trung điểm, chân vuông góc, phân giác và vị trí tạo tam giác cân hiện dưới dạng gợi ý khi kéo. Giữ **Shift** lúc thả nếu muốn đặt điểm đúng vị trí gợi ý. Khi chốt tam giác cân, mỗi cạnh bằng nhau có một vạch. Góc vuông và các cặp góc bằng nhau có ký hiệu tự cập nhật khi kéo hình. Đoạn nối di chuyển theo đầu mút và vị trí mới được lưu cùng bản vẽ. Nhấp đúp điểm có sẵn để đổi tên điểm. Tên điểm được lưu cùng bản vẽ.
- Bấm một điểm để chọn. Điểm đang chọn lớn hơn, đổi màu và có tên in đậm. Nhấn **Delete** hoặc **Xóa điểm** để xóa điểm cùng các hình phụ thuộc. Bấm một đoạn thẳng để chọn và nhấn **Delete** để xóa đoạn cùng các đường dựng dựa trên nó. Hai đầu mút vẫn giữ lại. Dùng **Hoàn tác** ngay sau khi xóa để khôi phục.
- Vẽ **Đường tròn** bằng cách kéo từ tâm ra mép. Với **Song song** hoặc **Vuông góc**, chọn một đoạn hoặc đường chuẩn rồi chọn điểm đi qua. Trong công cụ **Điểm**, kéo một điểm có sẵn để di chuyển. **Lưu hình** tải tệp JSON, **Mở tệp** khôi phục hình cùng các quan hệ dựng hình.
- **Đường cao tam giác** cho phép kéo đỉnh A hoặc chỉnh vị trí bằng thanh trượt. H tự cập nhật trên đường thẳng BC, kể cả khi nằm ngoài đoạn BC.
- **Mặt phẳng nghiêng** cho phép đổi góc của mặt dốc không ma sát và quan sát trọng lực, phản lực cùng thành phần trọng lực dọc dốc. Mũi tên được vẽ theo độ lớn tính từ cùng một tỉ lệ.

## Dựng hình V2

Mở tab **Dựng hình V2**. Dùng thanh công cụ nhanh để đặt nhiều điểm, vẽ đoạn hoặc đường tròn. Bật **Nối liên tiếp** trong công cụ **Đoạn** hoặc giữ **Shift** và nhấp từ một điểm để nối nhiều đoạn. **Thêm** mở danh mục có tìm kiếm không dấu và lọc theo lớp, chủ đề. Trên màn hình nhỏ, dùng thanh dưới để mở **Công cụ**, **Đối tượng** hoặc **Thuộc tính**. Khi vùng vẽ nhận tiêu điểm, dùng phím mũi tên để di chuyển hoặc tìm đối tượng, **Enter** để đặt hay chọn và **Esc** để hủy thao tác.

Khi khép kín các đoạn đã nối, bấm **Tạo tam giác**, **Tạo tứ giác** hoặc **Tạo đa giác** theo gợi ý để chọn cả hình bằng cách bấm vùng bên trong. Bấm cạnh hoặc cung góc để mở ô nhập ngay trên hình. **Ghi số đo hiện tại** thêm số đo tự cập nhật. **Khóa góc** và **Khóa độ dài** áp dụng ràng buộc theo cạnh hoặc đầu mút giữ nguyên. Nét đứt xem trước hình sau khi áp dụng. Khi có nhiều tia chung đỉnh, chọn cặp tia theo tên trong ô nhập hoặc dùng **Chọn góc** rồi chọn ba điểm. Trên màn hình nhỏ, hình và nét xem trước nằm phía trên ô nhập. Chọn **Bỏ khóa** trong ô nhập để gỡ ràng buộc đã đặt.

V2 tự lưu bản vẽ vào IndexedDB trên thiết bị. **Thư viện** có hình mẫu theo lớp, bản vẽ đã lưu và nút tạo bản vẽ **Hình phẳng/Oxy** hoặc **Không gian/Oxyz**. Nhập JSON hay sao chép bản nháp **Tự vẽ** sẽ tạo bản riêng. Dùng **Xuất hình** để tải SVG hoặc PNG theo khung vừa hình hay góc nhìn hiện tại, hoặc tải JSON để lưu các phép dựng, nhánh nghiệm, thuộc tính và góc nhìn.

Bấm bên trong tam giác hoặc tứ giác để chọn cả đa giác. Bấm một đỉnh hoặc cạnh đã dựng để chọn riêng. Với hình ghép từ nhiều đoạn, kéo một khung bao quanh từ nền trống hoặc bật **Quét chọn** rồi kéo từ bất kỳ chỗ nào trên bảng. Khung chọn các đối tượng nằm trọn bên trong. Giữ **Ctrl** hoặc **⌘** để thêm vào lựa chọn.

Trên bảng hình phẳng, rê chuột vào gần đỉnh, ở phía trong góc. Bấm cung hiện lên để mở ô số đo ngay trên hình. Chọn **Giữ cạnh**, nhập số đo rồi nhấn **Enter**. Đỉnh và cạnh màu tím giữ nguyên, cạnh kia xoay quanh đỉnh và giữ độ dài của nó. Bấm trực tiếp vào cạnh để nhập độ dài theo cách tương tự. Trong ô **Giữ đầu mút**, chọn điểm đứng yên rồi nhập số đo, có thể kèm đơn vị như `65 mm`. Điểm kia dịch dọc theo hướng cạnh và các góc đã khóa tiếp tục được giữ. Các đỉnh phụ thuộc của hình mẫu cập nhật để giữ tính chất hình, chẳng hạn bốn cạnh của hình vuông vẫn bằng nhau. Ứng dụng báo lỗi nếu số đo mới xung đột với phép dựng. Với màn hình cảm ứng, dùng **Chọn góc** rồi chạm vào đỉnh của hình đang chọn.

## Build production và kiểm thử

```sh
corepack yarn build
corepack yarn preview --host 127.0.0.1 --port 4180 --strictPort
```

Mở [bản preview production](http://127.0.0.1:4180). Có thể phục vụ toàn bộ thư mục `dist/` trên máy chủ tĩnh. Dùng HTTPS hoặc localhost để service worker tải và lưu các tài nguyên cho lần mở ngoại tuyến tiếp theo. Trình duyệt giữ riêng thư viện bản vẽ theo địa chỉ trang.

```sh
corepack yarn test
corepack yarn playwright install chromium firefox webkit
corepack yarn test:e2e
```

Lệnh `test:e2e` tự mở Vite preview trên cổng 4180. Thoát phiên preview thủ công trước khi chạy lệnh. Bộ kiểm thử chạy trên Chromium, Firefox, WebKit và một cấu hình mô phỏng cảm ứng.

Xem [ma trận chương trình và nghiệm thu](docs/v2-curriculum.md).
