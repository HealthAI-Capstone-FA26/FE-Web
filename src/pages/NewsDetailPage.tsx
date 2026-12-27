import { useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Footer } from '../components/layout/Footer';
import { ArrowLeft, Clock, Share2, ExternalLink } from 'lucide-react';

/* 
 * Design Archetype: Premium Utilitarian Minimalism & Editorial UI
 * - Warm monochrome background (#FAF9F6)
 * - Instrument Serif display title
 * - Crisp borders and high-contrast typography
 * - Spacious text container (max-w-[65ch] for prose)
 */

const newsDetails: Record<
  string,
  {
    title: string;
    date: string;
    category: string;
    image: string;
    sources: { label: string; url: string }[];
    content: React.ReactNode;
  }
> = {
  "featured": {
    title: "Các dấu hiệu cảnh báo sớm bệnh lý tim mạch không nên bỏ qua",
    date: "15/08/2026",
    category: "Nổi bật",
    image: "/images/hero_cardio.png",
    sources: [
      {
        label: "Báo Sức khỏe & Đời sống (Bộ Y tế) — 5 triệu chứng bệnh tim ở người trẻ & 9 nguyên tắc phòng ngừa từ sớm",
        url: "https://suckhoedoisong.vn/5-trieu-chung-benh-tim-o-nguoi-tre-bac-si-nhan-manh-9-nguyen-tac-phong-ngua-tu-som-169250929133600515.htm"
      },
      {
        label: "Trung tâm Kiểm soát bệnh tật TP.HCM (HCDC) — Đừng bỏ lỡ nhịp tim, chủ động chăm sóc sức khỏe",
        url: "https://hcdc.vn/dung-bo-lo-nhip-tim-chu-dong-cham-soc-suc-khoe-pPwdhI.html"
      }
    ],
    content: (
      <>
        <p className="mb-6 text-lg text-slate-700 leading-relaxed font-sans">
          Theo thống kê của ngành Y tế, mỗi năm tại Việt Nam có khoảng 200.000 người tử vong vì bệnh lý tim mạch — trở thành nguyên nhân gây tử vong hàng đầu và đang có xu hướng trẻ hóa. Bệnh thường tiến triển âm thầm, vì vậy việc nhận biết sớm các dấu hiệu cảnh báo đóng vai trò quyết định trong điều trị và phòng ngừa biến chứng.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">1. Đau tức ngực (Đau thắt ngực)</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Đây là triệu chứng điển hình nhất. Người bệnh thường có cảm giác đè nặng, bóp nghẹt hoặc thắt chặt ở vùng giữa ngực hoặc sau xương ức; cơn đau có thể lan lên cổ, hàm, vai, sau lưng hoặc xuống cánh tay trái. Cơn đau hay xuất hiện khi gắng sức, xúc động mạnh và dịu đi khi nghỉ ngơi. Nếu đau ngực dữ dội kéo dài trên vài phút và không giảm khi nghỉ, cần gọi cấp cứu 115 ngay vì đây có thể là dấu hiệu nhồi máu cơ tim cấp.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">2. Khó thở khi gắng sức hoặc khi nằm</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Cảm giác hụt hơi, thở dốc khi leo cầu thang, đi bộ nhanh hoặc nặng hơn là khó thở ngay cả khi nằm phẳng (phải kê cao gối hoặc ngồi dậy mới dễ thở) là dấu hiệu cảnh báo tim bơm máu kém, gây ứ dịch tại phổi (thường gặp trong suy tim).
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">3. Hồi hộp, đánh trống ngực, nhịp tim không đều</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Tim đập quá nhanh, quá chậm, bỏ nhịp hoặc đập thình thịch bất thường kèm choáng váng có thể là biểu hiện của rối loạn nhịp tim (như rung nhĩ — yếu tố làm tăng mạnh nguy cơ đột quỵ).
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">4. Phù chân, mệt mỏi kéo dài và chóng mặt</h3>
        <ul className="list-disc pl-6 mb-6 space-y-3 text-slate-600 font-sans">
          <li><strong>Phù nề chi dưới:</strong> Sưng phù ở bàn chân, mắt cá chân hoặc cẳng chân (đi giày dép thấy chật hơn bình thường) do cơ thể bị ứ dịch.</li>
          <li><strong>Mệt mỏi kiệt sức:</strong> Suy giảm rõ rệt khả năng gắng sức dù chỉ làm các công việc sinh hoạt nhẹ nhàng hằng ngày.</li>
          <li><strong>Chóng mặt, ngất xỉu hoặc tím tái:</strong> Xảy ra khi lượng máu giàu oxy cung cấp lên não và ngoại biên bị suy giảm đột ngột.</li>
        </ul>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">Khuyến cáo từ bác sĩ Tim mạch</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Khi xuất hiện một hoặc nhiều dấu hiệu trên, quý khách không nên chủ quan tự ý dùng thuốc tại nhà mà hãy đến Phòng khám Tim mạch 4AM để được bác sĩ thăm khám, đo sinh hiệu, thực hiện Điện tâm đồ (ECG), Siêu âm tim và xét nghiệm máu tầm soát kịp thời.
        </p>
      </>
    )
  },
  "1": {
    title: "6 biện pháp phòng chống bệnh tim mạch hiệu quả theo khuyến cáo ngành Y tế",
    date: "12/08/2026",
    category: "Y khoa",
    image: "/images/hero_general.png",
    sources: [
      {
        label: "Trung tâm Kiểm soát bệnh tật TP.HCM (HCDC) — Hiểu rõ hơn về phòng chống các bệnh tim mạch",
        url: "https://hcdc.vn/hieu-ro-hon-ve-phong-chong-cac-benh-tim-mach-2e740d03d00c048b467a2ef85df6cb37.html"
      },
      {
        label: "Báo Sức khỏe & Đời sống (Bộ Y tế) — 5 triệu chứng bệnh tim & 9 nguyên tắc phòng ngừa từ sớm",
        url: "https://suckhoedoisong.vn/5-trieu-chung-benh-tim-o-nguoi-tre-bac-si-nhan-manh-9-nguyen-tac-phong-ngua-tu-som-169250929133600515.htm"
      }
    ],
    content: (
      <>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Theo khuyến cáo của Bộ Y tế và Trung tâm Kiểm soát bệnh tật TP.HCM (HCDC), phần lớn các bệnh lý tim mạch bắt nguồn từ yếu tố lối sống và hoàn toàn có thể phòng ngừa hiệu quả nếu duy trì thói quen sinh hoạt khoa học kết hợp tầm soát định kỳ.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">1. Xây dựng chế độ dinh dưỡng tốt cho tim</h3>
        <ul className="list-disc pl-6 mb-6 space-y-3 text-slate-600 font-sans">
          <li><strong>Giảm muối (ăn nhạt):</strong> Duy trì lượng muối dưới 5g/ngày để phòng ngừa tăng huyết áp.</li>
          <li><strong>Tăng cường thực phẩm có lợi:</strong> Ăn nhiều rau xanh, trái cây tươi, ngũ cốc nguyên hạt, các loại hạt và cá giàu Omega-3.</li>
          <li><strong>Hạn chế chất béo xấu và đường:</strong> Giảm mỡ động vật, đồ chiên rán nhiều dầu mỡ, thực phẩm chế biến sẵn và đồ uống có đường.</li>
        </ul>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">2. Duy trì vận động thể lực đều đặn</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Người trưởng thành nên tập thể dục vừa sức từ 30 – 60 phút mỗi ngày (ít nhất 5 buổi/tuần hoặc tối thiểu 150 phút/tuần) với các môn như đi bộ nhanh, đạp xe, bơi lội, yoga; đồng thời hạn chế ngồi một chỗ quá lâu.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">3. Tuyệt đối không hút thuốc lá & hạn chế rượu bia</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Thuốc lá (kể cả thuốc lá điện tử và khói thuốc thụ động) làm tổn thương trực tiếp nội mạc mạch máu, thúc đẩy xơ vữa động mạch và hình thành cục máu đông. Rượu bia làm tăng huyết áp và gây hại cơ tim, vì vậy cần hạn chế tối đa.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">4. Kiểm soát cân nặng, giấc ngủ và căng thẳng</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Giữ chỉ số khối cơ thể (BMI) trong ngưỡng hợp lý cho người châu Á (18,5 – 22,9 kg/m²), kiểm soát vòng eo, ngủ đủ 7–8 giờ mỗi đêm và tránh stress kéo dài để giảm gánh nặng cho tim mạch.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">5. Tầm soát định kỳ các chỉ số nguy cơ</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Chủ động kiểm tra huyết áp, đường huyết, mỡ máu (Cholesterol, Triglyceride) và điện tâm đồ (ECG) định kỳ 1–2 lần/năm — đặc biệt ở người từ 30 tuổi trở lên hoặc có tiền sử gia đình mắc bệnh tim mạch, tăng huyết áp, đái tháo đường.
        </p>
      </>
    )
  },
  "2": {
    title: "Tăng huyết áp thầm lặng: Cách theo dõi tại nhà và phòng ngừa biến chứng tim mạch",
    date: "10/08/2026",
    category: "Y khoa",
    image: "/images/service_customer.png",
    sources: [
      {
        label: "Báo Sức khỏe & Đời sống (Bộ Y tế) — Chuyên gia tim mạch chỉ rõ những dấu hiệu người tăng huyết áp phải đến viện ngay",
        url: "https://suckhoedoisong.vn/chuyen-gia-tim-mach-chi-ro-nhung-dau-hieu-nguoi-tang-huyet-ap-phai-den-vien-ngay-169160779.htm"
      },
      {
        label: "Báo Sức khỏe & Đời sống (Bộ Y tế) — Vì sao huyết áp dễ tăng vọt vào buổi sáng và cách xử trí an toàn",
        url: "https://suckhoedoisong.vn/vi-sao-huyet-ap-de-tang-vot-vao-buoi-sang-va-cach-xu-tri-an-toan-169260827152943432.htm"
      }
    ],
    content: (
      <>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Tăng huyết áp được ngành Y tế gọi là "kẻ giết người thầm lặng" bởi đa số người bệnh không hề có triệu chứng rõ rệt ở giai đoạn đầu. Chỉ đến khi xuất hiện biến chứng nặng như đột quỵ, nhồi máu cơ tim, suy tim hoặc suy thận, nhiều người mới phát hiện mình mắc bệnh.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">Cách đo huyết áp đúng tại nhà</h3>
        <ul className="list-disc pl-6 mb-6 space-y-3 text-slate-600 font-sans">
          <li>Nghỉ ngơi yên tĩnh ít nhất 5 phút trước khi đo; không uống cà phê, hút thuốc hoặc vận động mạnh trong vòng 30 phút trước đó.</li>
          <li>Ngồi tựa lưng thẳng, hai chân đặt chạm sàn (không bắt chéo chân), đặt cánh tay ngang mức tim khi đo.</li>
          <li>Nên đo vào khung giờ cố định mỗi ngày (buổi sáng sau khi thức dậy và buổi tối trước khi ngủ) và ghi lại chỉ số để bác sĩ đánh giá khi tái khám.</li>
        </ul>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">Nguyên tắc kiểm soát tăng huyết áp bền vững</h3>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Người trưởng thành khỏe mạnh nên duy trì huyết áp dưới 120/80 mmHg. Với người đã được chẩn đoán tăng huyết áp, cần kết hợp ăn nhạt, tập luyện đều đặn và đặc biệt là <strong>tuân thủ uống thuốc đúng giờ, đúng liều theo đơn bác sĩ</strong> — tuyệt đối không tự ý ngưng thuốc khi thấy huyết áp ổn định trở lại.
        </p>
      </>
    )
  },
  "3": {
    title: "Phòng khám Tim mạch 4AM tầm soát huyết áp & điện tâm đồ miễn phí cho gần 300 người dân",
    date: "06/08/2026",
    category: "Sự kiện",
    image: "/images/hospital_customer_vn.png",
    sources: [
      { label: "Phòng khám Chuyên khoa Tim mạch 4AM — Bản tin cộng đồng", url: "/gioi-thieu" }
    ],
    content: (
      <>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Ngày 06/08, Phòng khám Tim mạch 4AM TP.HCM phối hợp cùng UBND phường Chợ Quán và Trạm Y tế địa phương tổ chức chương trình khám tầm soát tim mạch và tư vấn sức khỏe miễn phí cho gần 300 người dân, đặc biệt là người cao tuổi và các hộ có hoàn cảnh khó khăn.
        </p>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Trong khuôn khổ chương trình, đội ngũ bác sĩ và điều dưỡng của Phòng khám Tim mạch 4AM đã tiến hành đo huyết áp, kiểm tra chỉ số sinh hiệu, đo điện tâm đồ (ECG), test nhanh đường huyết và tư vấn trực tiếp về chế độ ăn giảm muối, cách nhận biết sớm dấu hiệu nhồi máu cơ tim và đột quỵ.
        </p>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Đại diện Phòng khám chia sẻ: "Tầm soát sớm huyết áp và nhịp tim giúp phát hiện kịp thời nhiều trường hợp tăng huyết áp, rối loạn nhịp chưa từng được chẩn đoán. Đây là hoạt động cộng đồng thường niên mà Phòng khám Tim mạch 4AM duy trì nhằm nâng cao nhận thức bảo vệ sức khỏe tim mạch cho người dân."
        </p>
      </>
    )
  },
  "4": {
    title: "Vai trò của Điện tâm đồ (ECG) và Siêu âm tim Doppler trong tầm soát bệnh tim mạch sớm",
    date: "01/08/2026",
    category: "Công nghệ",
    image: "/images/news_ecg_echo.jpg",
    sources: [
      {
        label: "Bệnh viện Đại học Y Dược TP.HCM — Vai trò của Điện tâm đồ (ECG) và Siêu âm tim trong khám sức khỏe tổng quát",
        url: "https://bvdaihoc.com.vn/thu-vien-suc-khoe/kham-suc-khoe-tong-quat-vai-tro-cua-dien-tam-do-ecg-va-sieu-am-tim-p-3352"
      },
      {
        label: "Hệ thống Y tế Vinmec — Điện tâm đồ trong bệnh mạch vành",
        url: "https://www.vinmec.com/vie/bai-viet/dien-tam-do-trong-benh-mach-vanh-vi"
      }
    ],
    content: (
      <>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Trong khám tim mạch ngoại trú, việc kết hợp thăm khám lâm sàng với các kỹ thuật cận lâm sàng không xâm lấn như Điện tâm đồ (ECG), Siêu âm tim Doppler màu và xét nghiệm sinh hóa máu giúp bác sĩ đánh giá toàn diện cấu trúc và hoạt động của trái tim.
        </p>
        <h3 className="text-2xl font-bold text-[#0d2a5c] mt-8 mb-4">Các cận lâm sàng cốt lõi tại Phòng khám Tim mạch 4AM</h3>
        <ul className="list-disc pl-6 mb-6 space-y-3 text-slate-600 font-sans">
          <li><strong>Điện tâm đồ (ECG 12 chuyển đạo):</strong> Ghi nhận hoạt động điện học của tim chỉ trong vài phút, giúp phát hiện sớm rối loạn nhịp tim, rung nhĩ, thiếu máu cơ tim hoặc dấu hiệu dày thất.</li>
          <li><strong>Siêu âm tim Doppler màu:</strong> Đánh giá trực quan buồng tim, chức năng co bóp cơ tim (EF), tình trạng hở/hẹp van tim và dòng chảy máu qua tim mà không gây đau hay ảnh hưởng bức xạ.</li>
          <li><strong>Xét nghiệm máu tầm soát nguy cơ:</strong> Định lượng bộ mỡ máu (Cholesterol toàn phần, LDL-C, HDL-C, Triglyceride), đường huyết (Glucose, HbA1c) và men tim khi cần thiết để xây dựng phác đồ dự phòng cá nhân hóa.</li>
        </ul>
        <p className="mb-6 text-slate-600 leading-relaxed font-sans">
          Toàn bộ kết quả cận lâm sàng và đơn thuốc tại Phòng khám Tim mạch 4AM đều được lưu trữ điện tử đồng bộ, giúp bác sĩ dễ dàng so sánh diễn tiến sức khỏe qua từng đợt tái khám.
        </p>
      </>
    )
  }
};

const NewsDetailPage = () => {
  const { id } = useParams();
  
  // Scroll to top when the component mounts
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  const newsItem = newsDetails[id as string];

  if (!newsItem) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col font-sans">
        <Header />
        <main className="flex-grow flex items-center justify-center py-20">
          <div className="text-center max-w-md px-6">
            <h2 className="text-2xl font-bold text-[#0d2a5c] uppercase mb-6">Không tìm thấy bài viết</h2>
            <Link to="/tin-tuc" className="group rounded-full px-5 py-2.5 bg-slate-900 text-white font-medium text-xs inline-flex items-center gap-3 hover:bg-slate-800 active:scale-[0.98] transition-all duration-300">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại trang tin tức</span>
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] font-sans flex flex-col selection:bg-[#E1F3FE] selection:text-[#1F6C9F]">
      <Header />
      
      <main className="flex-grow py-16 lg:py-24 max-w-4xl mx-auto px-6 lg:px-8 w-full z-10">
        
        {/* Navigation Back */}
        <Link 
          to="/tin-tuc" 
          className="group inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em] text-slate-500 hover:text-slate-950 transition-colors mb-8"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          <span>Danh sách tin tức</span>
        </Link>

        {/* Article Envelope */}
        <article className="border border-slate-200/50 bg-white rounded-2xl p-6 md:p-12 lg:p-16 shadow-sm shadow-slate-200/10">
          
          {/* Metadata Category */}
          <span className="inline-block rounded-full bg-[#E1F3FE] text-[#1F6C9F] px-2.5 py-0.5 text-[9px] uppercase tracking-wider font-bold mb-6">
            {newsItem.category}
          </span>

          {/* Title */}
          <h1 className="text-2xl md:text-3xl lg:text-4xl font-bold text-[#0d2a5c] uppercase tracking-tight leading-snug mb-6">
            {newsItem.title}
          </h1>

          {/* Clock & Share Meta */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-6 mb-8 text-xs text-slate-400">
            <div className="flex items-center gap-1.5">
              <Clock className="w-4 h-4" strokeWidth={1.5} />
              <span>Đăng ngày: {newsItem.date}</span>
            </div>
            <button className="flex items-center gap-1.5 text-slate-500 hover:text-slate-950 transition-colors bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-full border border-slate-200/40">
              <Share2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="font-semibold">Chia sẻ</span>
            </button>
          </div>

          {/* Featured Image - Clean Double Bezel look */}
          <div className="mb-10 bg-slate-100/60 p-2 rounded-2xl border border-slate-200/40">
            <div className="rounded-xl overflow-hidden aspect-[16/9]">
              <img 
                src={newsItem.image} 
                alt={newsItem.title} 
                className="w-full h-full object-cover object-top"
              />
            </div>
          </div>

          {/* Article Body */}
          <div className="prose prose-slate max-w-none prose-p:text-slate-600 prose-p:leading-relaxed prose-headings:font-bold prose-headings:text-[#0d2a5c]">
            {newsItem.content}
          </div>

          {/* Sources */}
          {newsItem.sources.length > 0 && (
            <div className="mt-10 pt-6 border-t border-slate-200/70">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Nguồn tham khảo
              </h4>
              <ul className="space-y-2">
                {newsItem.sources.map((src, idx) => (
                  <li key={idx} className="text-xs md:text-sm text-slate-600 flex items-center gap-2">
                    <ExternalLink className="w-3.5 h-3.5 text-[#0b3c8f] shrink-0" />
                    {src.url.startsWith('http') ? (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#0b3c8f] hover:underline font-medium"
                      >
                        {src.label}
                      </a>
                    ) : (
                      <Link to={src.url} className="text-[#0b3c8f] hover:underline font-medium">
                        {src.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

        </article>
      </main>

      <Footer />
    </div>
  );
};

export default NewsDetailPage;

