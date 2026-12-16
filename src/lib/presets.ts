import type { HumanizeLanguage, WritingRegister } from '../shared/types';

export interface SamplePreset {
  id: 'tr-academic' | 'tr-lit' | 'en-essay';
  titleTr: string;
  titleEn: string;
  language: HumanizeLanguage;
  register: WritingRegister;
  text: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'tr-academic',
    titleTr: 'Yapay Zekâ ve Eğitim Politikaları (Akademik Özet)',
    titleEn: 'AI & Education Policy (Turkish Academic Abstract)',
    language: 'tr',
    register: 'academic',
    text: `Günümüz dünyasında hızlı teknolojik gelişmeler eğitim süreçlerinde önemli bir rol oynamaktadır. Bu bağlamda, yapay zekâ destekli öğrenme sistemlerinin yükseköğretim kurumlarına entegrasyonu büyük önem taşımaktadır. Yapılan araştırmalar, kişiselleştirilmiş öğrenme ortamlarının öğrenci başarısını etkili bir şekilde artırdığını göstermektedir.

Bununla birlikte, algoritmik değerlendirme araçlarının akademik dürüstlük açısından bakıldığında çeşitli riskler barındırdığı da gözlemlenmektedir. Öte yandan, öğretim üyelerinin dijital okuryazarlık düzeyleri bu dönüşümün sürdürülebilir bir şekilde gerçekleşmesinde hayati bir öneme sahiptir.

Sonuç olarak, eğitim politikalarının teknolojik yeniliklerle uyumlu hâle getirilmesi gerekmektedir. Ek olarak, etik ilkelerin kapsamlı bir şekilde tanımlanması gelecekteki uygulamalar için sağlam bir yol haritası sunacaktır.`,
  },
  {
    id: 'tr-lit',
    titleTr: 'Kentsel Isı Adası Literatür Taraması',
    titleEn: 'Urban Heat Island Literature Review (Turkish)',
    language: 'tr',
    register: 'academic',
    text: `Hızla artan şehirleşme süreçleri, kentsel mikroklima dinamikleri üzerinde derin etkiler yaratmaktadır. Özellikle yoğun yapılaşmanın bulunduğu metropol alanlarında kentsel ısı adası etkisi dikkat çekici bir şekilde artış göstermektedir. Bu doğrultuda, uydu görüntüleri ve uzaktan algılama teknikleri araştırmacılar tarafından yaygın olarak kullanılmaktadır.

Önceki çalışmalar göz önünde bulundurulduğunda, yeşil alanların artırılmasının yüzey sıcaklıklarını düşürmede kritik bir öneme sahip olduğu anlaşılmaktadır. Dahası, geçirgen yüzey malzemelerinin tercih edilmesi termal konforun iyileştirilmesine katkı sağlamaktadır. Özetlemek gerekirse, iklim dirençli kent planlaması çok boyutlu bir yaklaşım gerektirmektedir.`,
  },
  {
    id: 'en-essay',
    titleTr: 'Akademik Araştırma Paragrafı (İngilizce)',
    titleEn: 'Supply Chain Resilience (English Research Draft)',
    language: 'en',
    register: 'academic',
    text: `In today's fast-paced global economy, supply chain resilience plays a crucial role in sustaining industrial competitiveness. Furthermore, digital twin technologies have emerged as a transformative paradigm shift that facilitates real-time risk visibility across multifaceted logistics networks. It is worth noting that firms leveraging predictive analytics demonstrate robust recovery capabilities during unforeseen disruptions.

Moreover, cross-functional collaboration underscores the paramount importance of transparent data governance. In conclusion, adopting a holistic and comprehensive framework is a testament to long-term operational adaptability.`,
  },
];
