# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: home-booking.spec.js >> Public Quick Booking Modal (index.html) >> LỖI 1: Filters doctors by specialty_id, resets on change, and preselects from doctor card
- Location: tests\e2e\home-booking.spec.js:5:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e4]:
      - link "Phòng khám MediSmart" [ref=e5] [cursor=pointer]:
        - /url: "#hero"
        - img "MediSmart" [ref=e6]
        - generic [ref=e7]: MediSmart
      - navigation "Menu chính" [ref=e8]:
        - link "Trang chủ" [ref=e9] [cursor=pointer]:
          - /url: "#hero"
        - link "Giới thiệu" [ref=e10] [cursor=pointer]:
          - /url: "#about"
        - link "Chuyên khoa" [ref=e11] [cursor=pointer]:
          - /url: "#specialties"
        - link "Đội ngũ bác sĩ" [ref=e12] [cursor=pointer]:
          - /url: "#doctors"
        - link "Dịch vụ" [ref=e13] [cursor=pointer]:
          - /url: "#services"
        - link "Quy trình đặt lịch" [ref=e14] [cursor=pointer]:
          - /url: "#process"
        - link "Liên hệ" [ref=e15] [cursor=pointer]:
          - /url: "#contact"
      - generic [ref=e16]:
        - link "Đăng nhập" [ref=e17] [cursor=pointer]:
          - /url: pages/auth/login.html
        - link "Đăng ký" [ref=e18] [cursor=pointer]:
          - /url: pages/auth/register.html
  - generic "Menu di động" [ref=e19]:
    - generic [ref=e20]:
      - link "MediSmart MediSmart" [ref=e21] [cursor=pointer]:
        - /url: "#hero"
        - img "MediSmart" [ref=e22]
        - generic [ref=e23]: MediSmart
      - button "Đóng menu" [ref=e24] [cursor=pointer]
    - navigation [ref=e28]:
      - link "Trang chủ" [ref=e29] [cursor=pointer]:
        - /url: "#hero"
      - link "Về phòng khám" [ref=e33] [cursor=pointer]:
        - /url: "#about"
      - link "Chuyên khoa khám" [ref=e36] [cursor=pointer]:
        - /url: "#specialties"
      - link "Đội ngũ bác sĩ" [ref=e42] [cursor=pointer]:
        - /url: "#doctors"
      - link "Dịch vụ y tế" [ref=e47] [cursor=pointer]:
        - /url: "#services"
      - link "Quy trình đặt lịch" [ref=e50] [cursor=pointer]:
        - /url: "#process"
      - link "Trợ lý sức khỏe AI" [ref=e53] [cursor=pointer]:
        - /url: "#ai-assistant"
      - link "Đánh giá người bệnh" [ref=e56] [cursor=pointer]:
        - /url: "#testimonials"
      - link "Hỗ trợ khẩn cấp 115" [ref=e59] [cursor=pointer]:
        - /url: "#sos"
      - link "Thông tin liên hệ" [ref=e62] [cursor=pointer]:
        - /url: "#contact"
    - generic [ref=e66]:
      - link "Đăng nhập" [ref=e67] [cursor=pointer]:
        - /url: pages/auth/login.html
      - link "Đăng ký bệnh nhân" [ref=e68] [cursor=pointer]:
        - /url: pages/auth/register.html
  - main [ref=e69]:
    - generic [ref=e72]:
      - generic [ref=e73]:
        - generic [ref=e74]: Phòng khám Đa khoa Quốc tế MediSmart
        - heading "Chăm sóc sức khỏe toàn diện, tận tâm đồng hành cùng bạn." [level=1] [ref=e79]
        - paragraph [ref=e80]: Chúng tôi mang đến dịch vụ chăm sóc sức khỏe chuyên nghiệp, đội ngũ bác sĩ tận tâm và quy trình đặt lịch khám thuận tiện, giúp bạn và gia đình an tâm gửi trọn niềm tin.
        - generic [ref=e81]:
          - button "Đặt lịch khám ngay" [ref=e82] [cursor=pointer]
          - link "Tìm hiểu dịch vụ" [ref=e86] [cursor=pointer]:
            - /url: "#services"
        - generic [ref=e90]:
          - generic [ref=e91]: Tiếp nhận ân cần, chu đáo
          - generic [ref=e96]: Không gian vô trùng chuẩn y khoa
          - generic [ref=e101]: Bác sĩ chuyên khoa đầu ngành
      - generic [ref=e106]:
        - generic [ref=e112]:
          - heading "Đặt lịch trực tuyến" [level=5] [ref=e113]
          - paragraph [ref=e114]: Nhanh chóng, chủ động thời gian
        - generic [ref=e135]:
          - heading "Đội ngũ bác sĩ chuyên khoa" [level=5] [ref=e136]
          - paragraph [ref=e137]: 100% bác sĩ tận tâm giàu kinh nghiệm
        - generic [ref=e138]: Chăm sóc tận tâm 24/7
    - generic [ref=e143]:
      - generic [ref=e144]:
        - generic [ref=e145]: Môi trường Y tế Chuẩn mực
        - paragraph [ref=e151]: Phòng khám MediSmart được xây dựng với tiêu chuẩn hiện đại, sạch khuẩn và tiện nghi, mang đến không gian thăm khám thoải mái, an toàn cho cả trẻ em và người lớn tuổi.
        - generic [ref=e152]:
          - generic [ref=e153]:
            - heading "Bác sĩ chuyên môn cao" [level=4] [ref=e154]
            - paragraph [ref=e157]: Thăm khám kỹ lưỡng, lắng nghe người bệnh.
          - generic [ref=e158]:
            - heading "Không gian vô trùng" [level=4] [ref=e159]
            - paragraph [ref=e162]: Kiểm soát nhiễm khuẩn nghiêm ngặt theo chuẩn y khoa.
          - generic [ref=e163]:
            - heading "Đặt hẹn không chờ lâu" [level=4] [ref=e164]
            - paragraph [ref=e167]: Ưu tiên khám đúng giờ hẹn đã xác nhận.
          - generic [ref=e168]:
            - heading "Chi phí minh bạch" [level=4] [ref=e169]
            - paragraph [ref=e172]: Bảng giá niêm yết rõ ràng, tư vấn trước khi thực hiện.
      - generic [ref=e173]:
        - generic [ref=e174]: Về phòng khám
        - heading "Nơi sức khỏe của bạn được nâng niu và chăm sóc" [level=2] [ref=e175]
        - paragraph [ref=e176]:
          - text: Với phương châm
          - emphasis [ref=e177]: "\"Y đức vẹn tròn – Tận tâm chăm sóc\""
          - text: ", Phòng khám Đa khoa MediSmart là địa chỉ y tế uy tín cho cá nhân và gia đình, kết hợp giữa tay nghề chuyên môn của các bác sĩ đầu ngành và dịch vụ chăm sóc ân cần."
        - list [ref=e178]:
          - listitem [ref=e179]:
            - generic [ref=e183]:
              - heading "Định hướng chăm sóc sức khỏe lấy người bệnh làm trung tâm" [level=4] [ref=e184]
              - paragraph [ref=e185]: Mỗi bệnh nhân đều được theo dõi sức khỏe liên tục, tư vấn phác đồ điều trị phù hợp với thể trạng cá nhân.
          - listitem [ref=e186]:
            - generic [ref=e190]:
              - heading "Môi trường khám chữa bệnh tiện nghi và thân thiện" [level=4] [ref=e191]
              - paragraph [ref=e192]: Không gian yên tĩnh, cơ sở vật chất khang trang giúp giảm bớt căng thẳng, âu lo khi đi khám bệnh.
          - listitem [ref=e193]:
            - generic [ref=e197]:
              - heading "Cam kết minh bạch và đồng hành dài lâu" [level=4] [ref=e198]
              - paragraph [ref=e199]: Giải thích kết quả xét nghiệm cặn kẽ, hướng dẫn chế độ sinh hoạt và nhắc lịch tái khám chu đáo.
        - link "Khám phá các chuyên khoa" [ref=e200] [cursor=pointer]:
          - /url: "#specialties"
    - generic [ref=e205]:
      - generic [ref=e206]:
        - generic [ref=e207]: Chuyên khoa
        - heading "Các chuyên khoa thăm khám" [level=2] [ref=e208]
        - paragraph [ref=e209]: Đội ngũ bác sĩ giàu kinh nghiệm phụ trách từng chuyên khoa, đảm bảo chẩn đoán chính xác và điều trị hiệu quả.
      - generic [ref=e210]:
        - generic [ref=e211]:
          - heading "Tim mạch" [level=3] [ref=e216]
          - paragraph [ref=e217]: Thăm khám, đo điện tâm đồ (ECG), siêu âm tim và theo dõi điều trị các bệnh lý mạch vành, tăng huyết áp, rối loạn nhịp tim.
          - button "Đặt lịch chuyên khoa" [ref=e218] [cursor=pointer]
        - generic [ref=e222]:
          - heading "Nội tổng quát" [level=3] [ref=e228]
          - paragraph [ref=e229]: Khám sức khỏe tổng quát định kỳ, tầm soát bệnh mạn tính (tiểu đường, gan mật, mỡ máu) và chẩn đoán điều trị các bệnh nội khoa.
          - button "Đặt lịch chuyên khoa" [ref=e230] [cursor=pointer]
        - generic [ref=e234]:
          - heading "Nhi khoa" [level=3] [ref=e239]
          - paragraph [ref=e240]: Chăm sóc sức khỏe toàn diện cho trẻ sơ sinh và trẻ nhỏ, điều trị bệnh hô hấp, tiêu hóa, tư vấn phát triển thể chất và dinh dưỡng.
          - button "Đặt lịch chuyên khoa" [ref=e241] [cursor=pointer]
        - generic [ref=e245]:
          - heading "Da liễu" [level=3] [ref=e249]
          - paragraph [ref=e250]: Khám và điều trị chuyên sâu các bệnh lý ngoài da, dị ứng, viêm da cơ địa, mụn trứng cá và tư vấn phục hồi da an toàn y khoa.
          - button "Đặt lịch chuyên khoa" [ref=e251] [cursor=pointer]
        - generic [ref=e255]:
          - heading "Tai Mũi Họng" [level=3] [ref=e259]
          - paragraph [ref=e260]: Nội soi chẩn đoán chính xác các bệnh lý viêm xoang, viêm họng, viêm amidan, viêm tai giữa bằng thiết bị nội soi độ nét cao.
          - button "Đặt lịch chuyên khoa" [ref=e261] [cursor=pointer]
        - generic [ref=e265]:
          - heading "Cơ xương khớp" [level=3] [ref=e270]
          - paragraph [ref=e271]: Chẩn đoán và điều trị đau nhức khớp, thoái hóa cột sống, thoát vị đĩa đệm, loãng xương và hướng dẫn phục hồi chức năng vận động.
          - button "Đặt lịch chuyên khoa" [ref=e272] [cursor=pointer]
      - button "Xem tất cả chuyên khoa & Đặt lịch hẹn" [ref=e277] [cursor=pointer]
    - generic [ref=e282]:
      - generic [ref=e283]:
        - generic [ref=e284]: Đội ngũ y tế
        - heading "Đội ngũ bác sĩ chuyên khoa" [level=2] [ref=e285]
        - paragraph [ref=e286]: Các bác sĩ MediSmart là những người thầy thuốc tận tâm, giàu kinh nghiệm thực tế tại các bệnh viện lớn và luôn lắng nghe người bệnh.
      - generic [ref=e287]:
        - generic [ref=e288]:
          - generic [ref=e289]: NVM
          - heading "PGS.TS Nguyễn Văn Minh" [level=3] [ref=e291]
          - generic [ref=e292]: Nội tổng quát
          - paragraph [ref=e293]: 15 năm kinh nghiệm
          - button "Đặt lịch khám" [ref=e297] [cursor=pointer]
        - generic [ref=e299]:
          - generic [ref=e300]: TTL
          - heading "TS.BS Trần Thị Lan" [level=3] [ref=e302]
          - generic [ref=e303]: Tim mạch
          - paragraph [ref=e304]: 12 năm kinh nghiệm
          - button "Đặt lịch khám" [active] [ref=e308] [cursor=pointer]
        - generic [ref=e310]:
          - generic [ref=e311]: PĐA
          - heading "BS.CKI Phạm Đức Anh" [level=3] [ref=e313]
          - generic [ref=e314]: Da liễu
          - paragraph [ref=e315]: 10 năm kinh nghiệm
          - button "Đặt lịch khám" [ref=e319] [cursor=pointer]
        - generic [ref=e321]:
          - generic [ref=e322]: LTH
          - heading "ThS.BS Lê Thị Hương" [level=3] [ref=e324]
          - generic [ref=e325]: Nhi khoa
          - paragraph [ref=e326]: 8 năm kinh nghiệm
          - button "Đặt lịch khám" [ref=e330] [cursor=pointer]
      - generic [ref=e332]:
        - paragraph [ref=e333]: "* Thông tin bác sĩ trên website là dữ liệu mẫu minh họa cho hoạt động của phòng khám."
        - button "Xem tất cả bác sĩ & Đặt lịch hẹn" [ref=e334] [cursor=pointer]
    - generic [ref=e339]:
      - generic [ref=e340]:
        - generic [ref=e341]: Dịch vụ y tế
        - heading "Dịch vụ chăm sóc sức khỏe toàn diện" [level=2] [ref=e342]
        - paragraph [ref=e343]: Cung cấp các gói dịch vụ thăm khám, xét nghiệm và tầm soát sức khỏe phù hợp với mọi lứa tuổi trong gia đình.
      - generic [ref=e344]:
        - generic [ref=e345]:
          - heading "Khám sức khỏe tổng quát" [level=3] [ref=e351]
          - paragraph [ref=e352]: Các gói khám sức khỏe tổng quát định kỳ cho cá nhân và gia đình, giúp tầm soát sớm các nguy cơ tiềm ẩn.
          - link "Tìm hiểu & Đặt hẹn" [ref=e353] [cursor=pointer]:
            - /url: "#"
        - generic [ref=e357]:
          - heading "Khám chuyên khoa chuyên sâu" [level=3] [ref=e363]
          - paragraph [ref=e364]: Thăm khám trực tiếp cùng bác sĩ chuyên môn trong các lĩnh vực Tim mạch, Nội khoa, Nhi khoa, Da liễu, Tai Mũi Họng.
          - link "Tìm hiểu & Đặt hẹn" [ref=e365] [cursor=pointer]:
            - /url: "#"
        - generic [ref=e369]:
          - heading "Xét nghiệm y khoa chuẩn xác" [level=3] [ref=e373]
          - paragraph [ref=e374]: Thực hiện các xét nghiệm máu, sinh hóa, miễn dịch bằng hệ thống máy tự động, trả kết quả nhanh chóng và bảo mật.
          - link "Tìm hiểu & Đặt hẹn" [ref=e375] [cursor=pointer]:
            - /url: "#"
        - generic [ref=e379]:
          - heading "Chẩn đoán hình ảnh kỹ thuật số" [level=3] [ref=e386]
          - paragraph [ref=e387]: Siêu âm màu 4D tổng quát và tim mạch, nội soi tai mũi họng độ nét cao hỗ trợ chẩn đoán chính xác tình trạng bệnh.
          - link "Tìm hiểu & Đặt hẹn" [ref=e388] [cursor=pointer]:
            - /url: "#"
        - generic [ref=e392]:
          - heading "Quản lý bệnh mạn tính gia đình" [level=3] [ref=e397]
          - paragraph [ref=e398]: Chương trình theo dõi định kỳ cho bệnh nhân huyết áp, tiểu đường, tim mạch với hồ sơ sức khỏe điện tử đồng bộ.
          - link "Tìm hiểu & Đặt hẹn" [ref=e399] [cursor=pointer]:
            - /url: "#"
        - generic [ref=e403]:
          - heading "Tư vấn dinh dưỡng & Tiêm chủng" [level=3] [ref=e412]
          - paragraph [ref=e413]: Tư vấn phác đồ dinh dưỡng phục hồi sau ốm, chế độ ăn khoa học và kiểm tra lịch tiêm chủng an toàn cho trẻ.
          - link "Tìm hiểu & Đặt hẹn" [ref=e414] [cursor=pointer]:
            - /url: "#"
    - generic [ref=e419]:
      - generic [ref=e420]:
        - generic [ref=e421]: Đặt lịch dễ dàng
        - heading "Quy trình đặt lịch khám trực tuyến" [level=2] [ref=e422]
        - paragraph [ref=e423]: Chỉ với 5 bước đơn giản, bạn có thể chủ động sắp xếp lịch khám mà không phải xếp hàng lấy số chờ đợi.
      - generic [ref=e424]:
        - generic [ref=e425]:
          - generic [ref=e426]: "1"
          - heading "Chọn chuyên khoa" [level=4] [ref=e427]
          - paragraph [ref=e428]: Lựa chọn chuyên khoa hoặc gói khám phù hợp nhu cầu.
        - generic [ref=e429]:
          - generic [ref=e430]: "2"
          - heading "Chọn bác sĩ" [level=4] [ref=e431]
          - paragraph [ref=e432]: Xem thông tin bác sĩ phụ trách và lựa chọn người khám.
        - generic [ref=e433]:
          - generic [ref=e434]: "3"
          - heading "Chọn ngày & giờ" [level=4] [ref=e435]
          - paragraph [ref=e436]: Chủ động chọn khung giờ khám thuận tiện trong tuần.
        - generic [ref=e437]:
          - generic [ref=e438]: "4"
          - heading "Điền thông tin" [level=4] [ref=e439]
          - paragraph [ref=e440]: Cung cấp họ tên và số điện thoại liên hệ xác nhận.
        - generic [ref=e441]:
          - generic [ref=e442]: "5"
          - heading "Xác nhận lịch hẹn" [level=4] [ref=e443]
          - paragraph [ref=e444]: Nhận thông báo xác nhận và đến khám đúng giờ đã chọn.
      - button "Đặt lịch khám ngay bây giờ" [ref=e446] [cursor=pointer]
    - generic [ref=e452]:
      - generic [ref=e453]:
        - generic [ref=e454]: Công nghệ hỗ trợ người bệnh
        - heading "Trợ lý sức khỏe thông minh" [level=2] [ref=e458]
        - paragraph [ref=e459]: Giúp bạn tiếp cận thông tin sức khỏe phổ thông và tìm hiểu các chuyên khoa phù hợp một cách thuận tiện, nhanh chóng 24/7 trước khi đến khám trực tiếp.
        - list [ref=e460]:
          - listitem [ref=e461]:
            - generic [ref=e465]:
              - heading "Hỏi đáp thông tin sức khỏe phổ thông" [level=4] [ref=e466]
              - paragraph [ref=e467]: Giải đáp thắc mắc về lối sống, chế độ ăn uống và các triệu chứng phổ biến.
          - listitem [ref=e468]:
            - generic [ref=e472]:
              - heading "Hỗ trợ nhận biết dấu hiệu cảnh báo" [level=4] [ref=e473]
              - paragraph [ref=e474]: Nhắc nhở các triệu chứng bất thường cần đi khám sớm tại cơ sở y tế.
          - listitem [ref=e475]:
            - generic [ref=e480]:
              - heading "Tìm hiểu chuyên khoa & dịch vụ" [level=4] [ref=e481]
              - paragraph [ref=e482]: Định hướng đúng chuyên khoa phù hợp với nhu cầu thăm khám.
          - listitem [ref=e483]:
            - generic [ref=e487]:
              - heading "Hướng dẫn tiếp cận dịch vụ đặt hẹn" [level=4] [ref=e488]
              - paragraph [ref=e489]: Hỗ trợ bệnh nhân kết nối với quy trình đăng ký khám tại phòng khám.
        - generic [ref=e493]:
          - strong [ref=e494]: "Lưu ý quan trọng:"
          - text: Trợ lý AI chỉ cung cấp thông tin tham khảo phổ thông, không có khả năng chẩn đoán bệnh, không thay thế ý kiến chuyên môn của bác sĩ và không kê đơn hay đề xuất liều thuốc. Khi có dấu hiệu nguy hiểm, vui lòng gọi cấp cứu 115 hoặc đến cơ sở y tế gần nhất.
        - button "Đặt lịch khám trực tiếp với Bác sĩ" [ref=e495] [cursor=pointer]
      - generic [ref=e499]:
        - generic [ref=e500]:
          - generic [ref=e505]:
            - heading "Trợ lý Sức khỏe MediSmart" [level=5] [ref=e506]
            - text: ● Sẵn sàng phản hồi
          - generic [ref=e507]: Thử nghiệm
        - generic [ref=e508]: Xin chào! Tôi là Trợ lý sức khỏe thông minh của MediSmart. Tôi có thể hỗ trợ bạn tìm hiểu giờ làm việc, chuyên khoa khám hoặc giải đáp thắc mắc sức khỏe phổ thông. Bạn cần hỗ trợ gì hôm nay?
        - generic [ref=e510]:
          - generic [ref=e511] [cursor=pointer]: Khám tim mạch khi nào?
          - generic [ref=e512] [cursor=pointer]: Giờ làm việc phòng khám?
          - generic [ref=e513] [cursor=pointer]: Đau đầu chóng mặt
        - generic [ref=e514]:
          - textbox "Nhập câu hỏi để thử nghiệm..." [ref=e515]
          - button "Gửi câu hỏi" [ref=e516] [cursor=pointer]
    - generic [ref=e521]:
      - generic [ref=e522]:
        - generic [ref=e523]: Cảm nhận người bệnh
        - heading "Người bệnh nói gì về chúng tôi?" [level=2] [ref=e524]
        - paragraph [ref=e525]: Sự hài lòng và an tâm của người bệnh là thước đo chính xác nhất cho chất lượng dịch vụ của phòng khám.
      - generic [ref=e526]:
        - generic [ref=e527]:
          - paragraph [ref=e539]: "\"Tôi khám tim mạch định kỳ ở MediSmart đã hơn 1 năm. Bác sĩ Lan giải thích kết quả rất tận tình, đặt lịch trước qua website đến là vào khám ngay, không phải chen chúc mệt mỏi như ở các bệnh viện đông đúc.\""
          - generic [ref=e540]:
            - generic [ref=e541]: HVH
            - generic [ref=e542]:
              - heading "Bác Hoàng Văn Hùng" [level=5] [ref=e543]
              - text: 62 tuổi • Bệnh nhân Tim mạch
        - generic [ref=e544]:
          - paragraph [ref=e556]: "\"Đưa bé đi khám Nhi ở đây rất an tâm. Không gian sạch sẽ, phòng khám vô trùng, bác sĩ Hương dỗ dành bé rất khéo và hướng dẫn chăm sóc dinh dưỡng chu đáo, không lạm dụng kháng sinh.\""
          - generic [ref=e557]:
            - generic [ref=e558]: NMA
            - generic [ref=e559]:
              - heading "Chị Nguyễn Mai Anh" [level=5] [ref=e560]
              - text: 34 tuổi • Phụ huynh bệnh nhi
        - generic [ref=e561]:
          - paragraph [ref=e573]: "\"Quy trình đặt hẹn online rất nhanh và chuẩn xác. Bác sĩ khám kỹ, nhân viên lễ tân hướng dẫn lịch sự. Đơn thuốc và kết quả xét nghiệm đều lưu trên điện thoại rất tiện tra cứu.\""
          - generic [ref=e574]:
            - generic [ref=e575]: TMT
            - generic [ref=e576]:
              - heading "Anh Trần Minh Trí" [level=5] [ref=e577]
              - text: 41 tuổi • Khám sức khỏe tổng quát
      - generic [ref=e578]: "* Các đánh giá trên là dữ liệu trải nghiệm mô phỏng của phòng khám trong quá trình vận hành dịch vụ."
    - generic [ref=e581]:
      - generic [ref=e582]:
        - heading "Bạn cần hỗ trợ y tế khẩn cấp?" [level=3] [ref=e583]
        - paragraph [ref=e587]:
          - text: Khi gặp các triệu chứng nguy kịch đe dọa tính mạng (đau thắt ngực dữ dội, khó thở cấp tính, co giật, ngất xỉu, tai nạn nặng), vui lòng
          - strong [ref=e588]: ngay lập tức gọi đường dây cấp cứu quốc gia 115
          - text: .
        - paragraph [ref=e589]: "* Lưu ý: Chức năng đặt lịch hẹn trực tuyến không thay thế cho cuộc gọi cấp cứu 115 trong các tình huống khẩn cấp."
      - generic [ref=e590]:
        - link "GỌI CẤP CỨU 115" [ref=e591] [cursor=pointer]:
          - /url: tel:115
        - 'button "Hotline: 0000000000" [ref=e595] [cursor=pointer]'
        - 'link "Hotline: 0000000000" [ref=e600] [cursor=pointer]':
          - /url: tel:0000000000
    - generic [ref=e605]:
      - generic [ref=e606]:
        - generic [ref=e607]: Thông tin liên hệ
        - heading "Liên hệ & Vị trí phòng khám" [level=2] [ref=e608]
        - paragraph [ref=e609]: Chúng tôi luôn sẵn sàng lắng nghe và giải đáp mọi thắc mắc của bạn về dịch vụ và lịch khám.
      - generic [ref=e610]:
        - generic [ref=e611]:
          - generic [ref=e617]:
            - heading "Địa chỉ phòng khám" [level=5] [ref=e618]
            - paragraph [ref=e619]: 196 đường Tân Triều, phường Thanh Liệt, Thành Phố Hà Nội
          - generic [ref=e624]:
            - heading "Tổng đài tư vấn & Đặt hẹn" [level=5] [ref=e625]
            - paragraph [ref=e626]:
              - strong [ref=e627]: 1900 1234
              - text: (Cước gọi theo quy định viễn thông)
          - generic [ref=e633]:
            - heading "Hòm thư điện tử" [level=5] [ref=e634]
            - paragraph [ref=e635]: contact@medismart.vn
          - generic [ref=e641]:
            - heading "Thời gian khám bệnh" [level=5] [ref=e642]
            - paragraph [ref=e643]: "Thứ 2 – Thứ 7: 07:00 – 20:00Chủ nhật: 07:30 – 11:30"
          - link "Xem chỉ đường Google Maps" [ref=e644] [cursor=pointer]:
            - /url: https://maps.google.com/?q=123+Nguyen+Hue,+District+1,+Ho+Chi+Minh+City
        - generic [ref=e648]:
          - heading "Gửi câu hỏi tư vấn cho phòng khám" [level=4] [ref=e649]
          - generic [ref=e650]:
            - generic [ref=e651]:
              - generic [ref=e652]: Họ và tên của bạn
              - textbox "Họ và tên của bạn" [ref=e653]:
                - /placeholder: "Ví dụ: Nguyễn Văn A"
            - generic [ref=e654]:
              - generic [ref=e655]: Số điện thoại liên hệ
              - textbox "Số điện thoại liên hệ" [ref=e656]:
                - /placeholder: "0912345678"
            - generic [ref=e657]:
              - generic [ref=e658]: Nội dung câu hỏi hoặc nhu cầu tư vấn
              - textbox "Nội dung câu hỏi hoặc nhu cầu tư vấn" [ref=e659]:
                - /placeholder: Bạn cần tư vấn về chuyên khoa hay dịch vụ nào?
            - button "Gửi câu hỏi tư vấn" [ref=e660] [cursor=pointer]
  - contentinfo [ref=e665]:
    - generic [ref=e666]:
      - generic [ref=e667]:
        - generic [ref=e668]:
          - link "MediSmart MediSmart" [ref=e669] [cursor=pointer]:
            - /url: "#hero"
            - img "MediSmart" [ref=e670]
            - generic [ref=e671]: MediSmart
          - paragraph [ref=e672]: Phòng khám Đa khoa Quốc tế MediSmart cam kết mang đến dịch vụ chăm sóc sức khỏe chất lượng cao, tận tâm, an toàn và đồng hành dài lâu cùng sức khỏe gia đình bạn.
          - generic [ref=e673]: "Giấy phép hoạt động KCB số: 04512/HCM-GPHĐ"
        - generic [ref=e674]:
          - heading "Khám phá" [level=4] [ref=e675]
          - list [ref=e676]:
            - listitem [ref=e677]:
              - link "Trang chủ" [ref=e678] [cursor=pointer]:
                - /url: "#hero"
            - listitem [ref=e679]:
              - link "Về phòng khám" [ref=e680] [cursor=pointer]:
                - /url: "#about"
            - listitem [ref=e681]:
              - link "Chuyên khoa thăm khám" [ref=e682] [cursor=pointer]:
                - /url: "#specialties"
            - listitem [ref=e683]:
              - link "Đội ngũ bác sĩ" [ref=e684] [cursor=pointer]:
                - /url: "#doctors"
            - listitem [ref=e685]:
              - link "Dịch vụ y tế" [ref=e686] [cursor=pointer]:
                - /url: "#services"
        - generic [ref=e687]:
          - heading "Dịch vụ & Tiện ích" [level=4] [ref=e688]
          - list [ref=e689]:
            - listitem [ref=e690]:
              - link "Đặt lịch khám trực tuyến" [ref=e691] [cursor=pointer]:
                - /url: "#"
            - listitem [ref=e692]:
              - link "Quy trình đặt lịch" [ref=e693] [cursor=pointer]:
                - /url: "#process"
            - listitem [ref=e694]:
              - link "Trợ lý sức khỏe AI" [ref=e695] [cursor=pointer]:
                - /url: "#ai-assistant"
            - listitem [ref=e696]:
              - link "Cảm nhận người bệnh" [ref=e697] [cursor=pointer]:
                - /url: "#testimonials"
            - listitem [ref=e698]:
              - link "Hỗ trợ khẩn cấp (115)" [ref=e699] [cursor=pointer]:
                - /url: "#sos"
        - generic [ref=e700]:
          - heading "Thông tin liên hệ" [level=4] [ref=e701]
          - list [ref=e702]:
            - listitem [ref=e703]:
              - generic [ref=e707]: 123 Nguyễn Huệ, P. Bến Nghé, Quận 1, TP. Hồ Chí Minh
            - listitem [ref=e708]:
              - generic [ref=e711]: "Hotline: 1900 1234 (7:00 – 20:00)"
            - listitem [ref=e712]:
              - generic [ref=e716]: "Email: contact@medismart.vn"
            - listitem [ref=e717]:
              - generic [ref=e721]: "Thứ 2 – Thứ 7: 07:00 – 20:00Chủ nhật: 07:30 – 11:30"
      - generic [ref=e722]:
        - generic [ref=e723]: © 2024 Phòng khám Đa khoa Quốc tế MediSmart. Tất cả quyền được bảo lưu.
        - generic [ref=e724]:
          - link "Điều khoản sử dụng" [ref=e725] [cursor=pointer]:
            - /url: "#"
          - generic [ref=e726]: •
          - link "Chính sách bảo mật dữ liệu y tế" [ref=e727] [cursor=pointer]:
            - /url: "#"
          - generic [ref=e728]: •
          - link "Quy trình cấp cứu" [ref=e729] [cursor=pointer]:
            - /url: "#"
  - region "Liên hệ nhanh" [ref=e730]:
    - link "Tư vấn Zalo" [ref=e731] [cursor=pointer]:
      - /url: https://zalo.me/0901234567
    - link "0000000000" [ref=e736] [cursor=pointer]:
      - /url: tel:0000000000
    - button "Đặt lịch khám" [ref=e741] [cursor=pointer]
  - button "Lên đầu trang" [ref=e746] [cursor=pointer]
  - dialog "Đặt lịch khám trực tuyến" [ref=e749]:
    - generic [ref=e750]:
      - heading "Đặt lịch khám trực tuyến" [level=3] [ref=e751]
      - button "Đóng" [ref=e754] [cursor=pointer]
    - generic [ref=e758]:
      - generic [ref=e759]:
        - generic [ref=e760]:
          - generic [ref=e761]:
            - generic [ref=e762]: Họ và tên *
            - textbox "Họ và tên *" [ref=e763]:
              - /placeholder: "Ví dụ: Nguyễn Văn An"
          - generic [ref=e764]:
            - generic [ref=e765]: Số điện thoại *
            - textbox "Số điện thoại *" [ref=e766]:
              - /placeholder: "0912345678"
        - generic [ref=e767]:
          - generic [ref=e768]: Chuyên khoa khám *
          - combobox "Chuyên khoa khám *" [ref=e769] [cursor=pointer]:
            - option "-- Chọn chuyên khoa --"
            - option "Nội tổng quát"
            - option "Nhi khoa" [selected]
            - option "Tai Mũi Họng"
        - generic [ref=e770]:
          - generic [ref=e771]: Bác sĩ phụ trách (Tùy chọn)
          - combobox "Bác sĩ phụ trách (Tùy chọn)" [ref=e772] [cursor=pointer]:
            - option "-- Bất kỳ bác sĩ sẵn sàng --"
            - option "ThS.BS. Phạm Thu Hoa" [selected]
        - generic [ref=e773]:
          - generic [ref=e774]:
            - generic [ref=e775]: Ngày khám *
            - textbox "Ngày khám *" [ref=e776]: 2026-12-28
          - generic [ref=e777]:
            - generic [ref=e778]: Khung giờ *
            - combobox "Khung giờ *" [ref=e779] [cursor=pointer]:
              - option "-- Chọn khung giờ --" [selected]
              - option "08:00 - 09:00 (đã qua)" [disabled]
              - option "09:00 - 10:00 (đã qua)" [disabled]
              - option "10:00 - 11:00 (đã qua)" [disabled]
              - option "14:00 - 15:00 (đã qua)" [disabled]
              - option "15:00 - 16:00 (đã qua)" [disabled]
              - option "16:00 - 17:00 (đã qua)" [disabled]
              - option "18:00 - 19:00 (đã qua)" [disabled]
        - generic [ref=e780]:
          - generic [ref=e781]: Triệu chứng hoặc lý do khám
          - textbox "Triệu chứng hoặc lý do khám" [ref=e782]:
            - /placeholder: "Ví dụ: Đau đầu, mệt mỏi, khám sức khỏe định kỳ..."
      - generic [ref=e783]:
        - button "Hủy bỏ" [ref=e784] [cursor=pointer]
        - button "Xác nhận đặt lịch" [ref=e785] [cursor=pointer]
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { attachErrorCollectors } from './helpers.mjs';
  3  | 
  4  | test.describe('Public Quick Booking Modal (index.html)', () => {
  5  |   test('LỖI 1: Filters doctors by specialty_id, resets on change, and preselects from doctor card', async ({ page }, testInfo) => {
  6  |     if (testInfo.project.name !== 'desktop') return;
  7  |     const { consoleErrors } = attachErrorCollectors(page);
  8  | 
  9  |     await page.goto('/index.html');
  10 |     await page.waitForSelector('#bookingSpecialty option[value="1"]', { state: 'attached' });
  11 | 
  12 |     // 1. Click "Đặt lịch khám" on doctor #2 (TS.BS Trần Thị Lan, Tim mạch specialtyId=2)
  13 |     await page.locator('[data-open-booking][data-doctor-id="2"]').click();
  14 |     await expect(page.locator('#quickBookingModal')).toHaveClass(/show/);
  15 |     await expect(page.locator('#bookingSpecialty')).toHaveValue('2');
  16 |     await expect(page.locator('#bookingDoctor')).toHaveValue('2');
  17 | 
  18 |     // Only doctors in specialty 2 should be listed
  19 |     const docOptions = await page.locator('#bookingDoctor option').allTextContents();
  20 |     expect(docOptions[0]).toContain('-- Bất kỳ bác sĩ sẵn sàng --');
  21 |     expect(docOptions.some((t) => t.includes('Nguyễn Văn Minh'))).toBe(false);
> 22 |     expect(docOptions.some((t) => t.includes('Trần Thị Lan'))).toBe(true);
     |                                                                ^ Error: expect(received).toBe(expected) // Object.is equality
  23 | 
  24 |     // 2. Change specialty to 1 -> resets doctor to "" ("Bất kỳ") and lists only specialty 1 doctors
  25 |     await page.selectOption('#bookingSpecialty', '1');
  26 |     await expect(page.locator('#bookingDoctor')).toHaveValue('');
  27 |     await expect(page.locator('#bookingDoctor')).toContainText('Nguyễn Văn Minh');
  28 |     const spec1Docs = await page.locator('#bookingDoctor option').allTextContents();
  29 |     expect(spec1Docs.some((t) => t.includes('Nguyễn Văn Minh'))).toBe(true);
  30 |     expect(spec1Docs.some((t) => t.includes('Trần Thị Lan'))).toBe(false);
  31 | 
  32 |     expect(consoleErrors).toEqual([]);
  33 |   });
  34 | 
  35 |   test('LỖI 2: Two tabs booking same doctor, date, slot -> second tab gets 409 inside modal and reloads slots', async ({ context }, testInfo) => {
  36 |     if (testInfo.project.name !== 'desktop') return;
  37 | 
  38 |     const tab1 = await context.newPage();
  39 |     const tab2 = await context.newPage();
  40 | 
  41 |     await tab1.goto('/index.html');
  42 |     await tab2.goto('/index.html');
  43 | 
  44 |     // Open modal in both tabs for Doctor 1, Future date (today + 3 days), Slot 09:00
  45 |     const futureDate = await tab1.evaluate(() => {
  46 |       const d = new Date();
  47 |       d.setDate(d.getDate() + 3);
  48 |       return d.toISOString().slice(0, 10);
  49 |     });
  50 |     await tab1.locator('[data-open-booking][data-doctor-id="1"]').click();
  51 |     await tab1.fill('#bookingName', 'Nguyễn Văn A');
  52 |     await tab1.fill('#bookingPhone', '0911111111');
  53 |     await tab1.fill('#bookingDate', futureDate);
  54 |     await tab1.waitForTimeout(250);
  55 |     await tab1.selectOption('#bookingTime', '09:00');
  56 | 
  57 |     await tab2.locator('[data-open-booking][data-doctor-id="1"]').click();
  58 |     await tab2.fill('#bookingName', 'Trần Thị B');
  59 |     await tab2.fill('#bookingPhone', '0922222222');
  60 |     await tab2.fill('#bookingDate', futureDate);
  61 |     await tab2.waitForTimeout(250);
  62 |     await tab2.selectOption('#bookingTime', '09:00');
  63 | 
  64 |     // Tab 1 submits -> succeeds and closes modal
  65 |     await tab1.click('#submitBookingBtn');
  66 |     await expect(tab1.locator('#quickBookingModal')).not.toHaveClass(/show/);
  67 |     await expect(tab1.locator('#toastContainer')).toContainText('Đặt lịch thành công');
  68 | 
  69 |     // Tab 2 submits same doctor + date + slot -> rejected with 409, modal stays open, error shown, slot marked (đã kín)
  70 |     await tab2.click('#submitBookingBtn');
  71 |     await expect(tab2.locator('#quickBookingModal')).toHaveClass(/show/);
  72 |     await expect(tab2.locator('#bookingModalError')).toBeVisible();
  73 |     await expect(tab2.locator('#bookingModalError')).toContainText('Khung giờ này vừa có người đặt');
  74 |     await expect(tab2.locator('#bookingTime option[value="09:00"]')).toBeDisabled();
  75 |     await expect(tab2.locator('#bookingTime option[value="09:00"]')).toContainText('(đã kín)');
  76 | 
  77 |     await tab1.close();
  78 |     await tab2.close();
  79 |   });
  80 | });
  81 | 
```