// The twelve inputs of models/dacn2-v8-12f, in model order. Selected from the thirty
// measured values; not the twelve features of the original report.
export const modelFeatures = [
  {
    key: 'r_no_grease',
    name: 'Tỷ lệ thiếu TLS GREASE',
    unit: 'Tỷ lệ (0–1)',
    meaning: 'Phần request đi qua kết nối TLS không có giá trị GREASE.',
    source: 'TLS ClientHello nối với request trong cửa sổ 5 giây.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'h_query',
    name: 'Entropy query string',
    unit: 'Bit (log₂)',
    meaning: 'Mức đa dạng của query string trong cửa sổ.',
    source: 'Phân bố HMAC của query tại Gateway, không lưu query thô.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'r_ip',
    name: 'Request trung bình mỗi IP',
    unit: 'Request / giây / IP',
    meaning: 'Cường độ request trung bình của mỗi IP hoạt động.',
    source: 'Số request chia số IP peer, chia 5 giây.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'l_markov',
    name: 'Độ phù hợp chuỗi điều hướng',
    unit: 'Log tự nhiên trung bình',
    meaning: 'Mức phù hợp của chuỗi truy cập với người dùng bình thường.',
    source:
      'Chuỗi route theo IP và mô hình Markov chỉ fit trên tập train Normal.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 't_up',
    name: 'Độ trễ backend trung bình',
    unit: 'Giây',
    meaning: 'Thời gian phản hồi upstream trung bình.',
    source: 'Thời gian RoundTrip đến hết body do Gateway đo.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_min_rest',
    name: 'Khoảng nghỉ dài nhất (IP thấp nhất)',
    unit: 'Giây',
    meaning:
      'Lần nghỉ dài nhất của IP ít nghỉ nhất; gần 0 nghĩa là có IP gửi liên tục.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_min_gap_cv',
    name: 'Độ thất thường của nhịp (IP đều nhất)',
    unit: 'Hệ số biến thiên',
    meaning:
      'Độ lệch chuẩn chia trung bình khoảng cách request; thấp nghĩa là đều như máy.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_min_unique_query_per_query',
    name: 'Tỷ lệ query không lặp (IP thấp nhất)',
    unit: 'Tỷ lệ (0–1)',
    meaning: 'Số query khác nhau chia số request có query, lấy IP thấp nhất.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_min_repeat_route',
    name: 'Tỷ lệ gọi lại cùng route (IP thấp nhất)',
    unit: 'Tỷ lệ (0–1)',
    meaning: 'Phần request liên tiếp trùng route, lấy IP thấp nhất.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_max_pause_fraction',
    name: 'Tỷ lệ khoảng nghỉ trên 0,5 giây (IP cao nhất)',
    unit: 'Tỷ lệ (0–1)',
    meaning: 'Phần khoảng cách giữa request dài hơn 0,5 giây, lấy IP cao nhất.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_max_unique_query_per_request',
    name: 'Tỷ lệ query mới trên request (IP cao nhất)',
    unit: 'Tỷ lệ (0–1)',
    meaning:
      'Số query khác nhau chia số request; cao gợi ý đổi query để né cache.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
  {
    key: 'client_max_repeat_route',
    name: 'Tỷ lệ gọi lại cùng route (IP cao nhất)',
    unit: 'Tỷ lệ (0–1)',
    meaning: 'Phần request liên tiếp trùng route, lấy IP cao nhất.',
    source:
      'Số đo theo từng IP trên tối đa 15 giây gần nhất (feature-window.cjs); IP cần ít nhất 3 request.',
    gap: 'Bộ điều khiển tính khi chạy lab; dashboard chưa nhận giá trị này.',
  },
] as const;
