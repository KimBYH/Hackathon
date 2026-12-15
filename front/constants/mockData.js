// ============================================================================
// 1. 풍부한 목업 데이터 (Mock Data) - 여성(FEMALE) / 남성(MALE) 분리 체형 시스템
// ============================================================================

export const BODY_TYPES_BY_GENDER = {
  FEMALE: {
    STRAIGHT: {
      id: 'STRAIGHT',
      typeName: '스트레이트 체형 (탄탄 밸런스형)',
      englishName: 'STRAIGHT TYPE',
      badgeTag: '#스트레이트_체형',
      summary:
        '상·하체 비율이 균형 잡혀 있고 입체감이 돋보이는 탄탄한 체형입니다. 군더더기 없는 깔끔한 I라인 실루엣과 적당히 힘 있는 소재를 매치하면 고급스럽고 세련된 분위기를 극대화할 수 있습니다.',
      metrics: {
        upperLowerRatio: '4.9 : 5.1',
        upperPercent: 49,
        lowerPercent: 51,
        shoulderScore: 82,
        hipScore: 80,
        balanceComment: '상·하체 황금 밸런스 (이상적 비율)'
      },
      doTips: [
        '목선이 시원하게 드러나는 V넥, U넥, 스퀘어넥 상의',
        '탄탄하고 각이 잡힌 테일러드 자켓 및 스트레이트 핏 슬랙스',
        '허리선이 너무 높지 않은 정위치(Low~Mid) 하이웨이스트 팬츠'
      ],
      dontTips: [
        '상체를 부해 보이게 만드는 과도한 프릴, 퍼프 소매, 터틀넥',
        '너무 얇고 흐물거리는 오버사이즈 니트나 루즈한 가디건'
      ],
      outfits: [
        {
          id: 'f-st-1',
          tag: '#데일리룩',
          title: '모던 미니멀 V넥 니트 & 스트레이트 데님',
          imageUrl:
            'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80',
          reason:
            '시원하게 파인 V넥 니트가 상체의 입체감을 정돈해주고, 일자로 떨어지는 생지 데님이 다리 라인을 길고 곧게 연출합니다.',
          items: [
            { category: '상의', name: '파인 울 V넥 슬림 니트', brand: 'COS (코스)', price: '135,000원' },
            { category: '하의', name: '셀비지 스트레이트 핏 데님', brand: 'ARKET (아르켓)', price: '119,000원' },
            { category: '신발', name: '스퀘어 토 레더 로퍼', brand: 'MASSIMO DUTTI', price: '189,000원' }
          ]
        },
        {
          id: 'f-st-2',
          tag: '#오피스룩',
          title: '클래식 싱글 테일러드 셋업 수트',
          imageUrl:
            'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&q=80',
          reason:
            '어깨 패드가 과하지 않고 직선으로 떨어지는 테일러드 자켓이 스트레이트 체형 특유의 깔끔하고 지적인 매력을 가장 잘 살려줍니다.',
          items: [
            { category: '아우터', name: '울 블렌드 싱글 브레스트 블레이저', brand: 'STUDIO TOMBOY', price: '259,000원' },
            { category: '상의', name: '실키 텐셀 라운드 이너 티셔츠', brand: 'RECTO (렉토)', price: '88,000원' },
            { category: '하의', name: '센터 프레스 슬림 슬랙스', brand: 'TIME (타임)', price: '295,000원' }
          ]
        },
        {
          id: 'f-st-3',
          tag: '#데이트룩',
          title: '스퀘어넥 셔츠 & 미디 H라인 스커트',
          imageUrl:
            'https://images.unsplash.com/photo-1485968579580-b6d095142e6e?auto=format&fit=crop&w=800&q=80',
          reason:
            '쇄골 라인을 드러내는 스퀘어넥 셔츠와 무릎 아래로 깔끔하게 떨어지는 H라인 스커트가 군더더기 없는 세련된 실루엣을 완성합니다.',
          items: [
            { category: '상의', name: '코튼 포플린 스퀘어넥 블라우스', brand: 'AND YOU (앤유)', price: '148,000원' },
            { category: '하의', name: '백 슬릿 미디 H라인 스커트', brand: 'OURHOME', price: '112,000원' },
            { category: '신발', name: '슬링백 미들 힐 펌프스', brand: 'RACHEL COX', price: '165,000원' }
          ]
        }
      ]
    },

    INVERTED_TRIANGLE: {
      id: 'INVERTED_TRIANGLE',
      typeName: '역삼각형 체형 (어깨 프레임 강조형)',
      englishName: 'INVERTED TRIANGLE TYPE',
      badgeTag: '#역삼각형_체형',
      summary:
        '어깨 라인이 시원하게 뻗어 있어 옷걸이가 좋고 상체 비율이 돋보이는 모델형 체형입니다. 상의는 부드럽게 힘을 빼고 하체에 볼륨감과 디테일을 더해 시선을 아래로 분산시키면 완벽한 밸런스가 완성됩니다.',
      metrics: {
        upperLowerRatio: '5.3 : 4.7',
        upperPercent: 53,
        lowerPercent: 47,
        shoulderScore: 92,
        hipScore: 68,
        balanceComment: '상체 프레임 발달형 (하체 볼륨 보완 추천)'
      },
      doTips: [
        '어깨선을 부드럽게 감싸주는 래글런(나그랑) 소매 및 드롭 숄더',
        '하체에 자연스러운 볼륨을 주는 와이드 팬츠, 플리츠 및 A라인 스커트',
        '상의는 어둡고 차분한 톤, 하의는 밝거나 패턴이 있는 컬러 매치'
      ],
      dontTips: [
        '어깨를 넓어 보이게 하는 보트넥, 오프숄더, 각진 파워 숄더 패드',
        '하체가 빈약해 보일 수 있는 초밀착 스키니 진이나 레깅스 단독 착용'
      ],
      outfits: [
        {
          id: 'f-it-1',
          tag: '#데일리룩',
          title: '래글런 헨리넥 탑 & 핀턱 와이드 슬랙스',
          imageUrl:
            'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=800&q=80',
          reason:
            '어깨 봉제선이 없는 래글런 소매가 상체 프레임을 부드럽게 보정하고, 투턱 와이드 팬츠가 하체에 안정적인 볼륨감을 채워줍니다.',
          items: [
            { category: '상의', name: '코튼 모달 래글런 긴팔 티셔츠', brand: 'INSILENCE (인사일런스)', price: '59,000원' },
            { category: '하의', name: '투턱 릴렉스드 와이드 팬츠', brand: 'ANDERSSON BELL', price: '179,000원' },
            { category: '신발', name: '청키 아웃솔 레더 스니커즈', brand: 'NEW BALANCE', price: '159,000원' }
          ]
        },
        {
          id: 'f-it-2',
          tag: '#오피스룩',
          title: '차콜 실키 블라우스 & 아이보리 플레어 스커트',
          imageUrl:
            'https://images.unsplash.com/photo-1550614000-4895a10e1bfd?auto=format&fit=crop&w=800&q=80',
          reason:
            '수축색인 차콜 컬러 상의로 상체를 슬림하게 연출하고, 화사한 아이보리 A라인 스커트로 시선을 아래로 유도해 이상적인 모래시계 비율을 만듭니다.',
          items: [
            { category: '상의', name: '드레이프 셔링 차콜 블라우스', brand: 'MICHAA (미샤)', price: '219,000원' },
            { category: '하의', name: '하이웨이스트 플레어 롱 스커트', brand: 'SISLEY (시슬리)', price: '188,000원' },
            { category: '신발', name: '포인티드 토 스틸레토 힐', brand: 'SUECOMMA BONNIE', price: '248,000원' }
          ]
        },
        {
          id: 'f-it-3',
          tag: '#데이트룩',
          title: '루즈핏 V넥 가디건 & 카고 파라슈트 팬츠',
          imageUrl:
            'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=800&q=80',
          reason:
            '드롭 숄더 가디건으로 여리여리한 상체 라인을 만들고, 포켓 디테일이 있는 카고 팬츠로 하체에 트렌디한 무게감을 더해줍니다.',
          items: [
            { category: '상의', name: '알파카 블렌드 드롭숄더 가디건', brand: 'MARITHE', price: '139,000원' },
            { category: '하의', name: '코튼 나일론 파라슈트 카고 팬츠', brand: 'MATIN KIM', price: '158,000원' },
            { category: '신발', name: '메리제인 플랫 슈즈', brand: 'ROCKFISH', price: '98,000원' }
          ]
        }
      ]
    },

    WAVE: {
      id: 'WAVE',
      typeName: '웨이브 체형 (하체 볼륨·슬림 상체형)',
      englishName: 'WAVE TYPE',
      badgeTag: '#웨이브_체형',
      summary:
        '상체가 가늘고 허리 라인이 잘록하며 골반과 하체에 여성스러운 곡선미가 있는 체형입니다. 시선을 상체로 끌어올리는 크롭 기장과 하이웨이스트 라인을 활용하면 다리가 훨씬 길고 비율이 극대화됩니다.',
      metrics: {
        upperLowerRatio: '4.4 : 5.6',
        upperPercent: 44,
        lowerPercent: 56,
        shoulderScore: 68,
        hipScore: 90,
        balanceComment: '슬림 상체 & 곡선 하체형 (하이웨이스트 핏 추천)'
      },
      doTips: [
        '허리 위치를 높여 다리를 길어 보이게 하는 크롭 자켓 및 크롭 니트',
        '상체에 화사한 볼륨감을 주는 보트넥, 오프숄더, 셔링 디테일 상의',
        '골반 라인을 부드럽게 감싸며 떨어지는 하이웨이스트 세미 와이드 팬츠'
      ],
      dontTips: [
        '엉덩이를 어중간하게 덮어 다리가 짧아 보이는 롱 티셔츠/롱 자켓',
        '골반 부위에 가로 절개나 과한 포켓 장식이 달린 로우라이즈 팬츠'
      ],
      outfits: [
        {
          id: 'f-wv-1',
          tag: '#데일리룩',
          title: '크롭 부클 가디건 & 하이웨이스트 부츠컷 데님',
          imageUrl:
            'https://images.unsplash.com/photo-1581044777550-4cfa60707c03?auto=format&fit=crop&w=800&q=80',
          reason:
            '허리선 위에서 딱 떨어지는 크롭 가디건이 시선을 위로 끌어올리고, 무릎부터 자연스럽게 퍼지는 세미 부츠컷이 골반과 허벅지 라인을 슬림하게 보정합니다.',
          items: [
            { category: '상의', name: '골드 버튼 크롭 트위드 가디건', brand: 'GROVE (그로브)', price: '128,000원' },
            { category: '하의', name: '하이웨이스트 세미 부츠컷 진', brand: 'PLAC (플랙)', price: '139,000원' },
            { category: '신발', name: '스웨이드 앵클 부츠', brand: 'SAPPUN', price: '69,000원' }
          ]
        },
        {
          id: 'f-wv-2',
          tag: '#오피스룩',
          title: '숏 트위드 자켓 & 하이웨이스트 턱 슬랙스',
          imageUrl:
            'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=800&q=80',
          reason:
            '상체에 입체감을 주는 트위드 소재의 숏 자켓이 가녀린 상체를 보완해주며, 하이웨이스트 슬랙스가 우아한 롱다리 비율을 완성합니다.',
          items: [
            { category: '아우터', name: '크롭 라운드넥 트위드 자켓', brand: 'JIGOTT (지고트)', price: '319,000원' },
            { category: '하의', name: '하이웨이스트 원턱 와이드 슬랙스', brand: '8SECONDS', price: '59,900원' },
            { category: '신발', name: '클래식 펌프스 미들힐', brand: 'TANDY', price: '178,000원' }
          ]
        },
        {
          id: 'f-wv-3',
          tag: '#데이트룩',
          title: '오프숄더 니트 & 머메이드 롱 스커트',
          imageUrl:
            'https://images.unsplash.com/photo-1496747611176-843222e1e57c?auto=format&fit=crop&w=800&q=80',
          reason:
            '웨이브 체형의 가장 큰 장점인 가녀린 어깨와 잘록한 허리 라인을 강조하여 페미닌하고 우아한 실루엣을 극대화합니다.',
          items: [
            { category: '상의', name: '소프트 립 오프숄더 니트 풀오버', brand: 'RONRON (론론)', price: '89,000원' },
            { category: '하의', name: '새틴 바이어스 컷 머메이드 스커트', brand: 'ATHE VANESSABRUNO', price: '238,000원' },
            { category: '신발', name: '스트랩 샌들 힐', brand: 'CHARLES & KEITH', price: '85,000원' }
          ]
        }
      ]
    }
  },

  MALE: {
    STRAIGHT: {
      id: 'STRAIGHT',
      typeName: '스트레이트 체형 (입체적 상체형)',
      englishName: 'STRAIGHT TYPE',
      badgeTag: '#스트레이트_체형',
      summary:
        '상체에 입체감과 탄탄한 근육량이 돋보이며 전체적인 비율이 균형 잡힌 체형입니다. 군더더기 없는 깔끔한 I라인 실루엣과 적당히 힘이 있는 코튼·울 소재를 매치하면 가장 세련되고 단정한 분위기를 완성할 수 있습니다.',
      metrics: {
        upperLowerRatio: '5.0 : 5.0',
        upperPercent: 50,
        lowerPercent: 50,
        shoulderScore: 86,
        hipScore: 82,
        balanceComment: '입체적 상체 & 황금 밸런스 (클래식·테일러드 핏 최적화)'
      },
      doTips: [
        '목선이 깔끔하게 드러나는 오픈 카라 셔츠, V넥 니트 및 테일러드 자켓',
        '탄탄한 원단으로 일자로 곧게 떨어지는 레귤러·스트레이트 핏 슬랙스',
        '상의를 바지 안에 깔끔하게 정돈해 입는 클래식 턱인(Tuck-in) 연출'
      ],
      dontTips: [
        '상체를 부해 보이게 만드는 과도한 빅사이즈 오버핏이나 두꺼운 터틀넥',
        '너무 얇고 흐물거려 상체 라인에 불필요하게 달라붙는 얇은 티셔츠'
      ],
      outfits: [
        {
          id: 'm-st-1',
          tag: '#데일리룩',
          title: '오픈 카라 니트 폴로 & 스트레이트 슬랙스',
          imageUrl:
            'https://images.unsplash.com/photo-1617137968427-85924c800a22?auto=format&fit=crop&w=800&q=80',
          reason:
            '시원한 오픈 카라 네크라인이 상체의 입체감을 정돈해주고, 직선으로 떨어지는 스트레이트 슬랙스가 다리 라인을 길고 깔끔하게 연출합니다.',
          items: [
            { category: '상의', name: '하이게이지 울 오픈 카라 폴로 니트', brand: 'INSILENCE MEN', price: '98,000원' },
            { category: '하의', name: '센터 프레스 스트레이트 핏 슬랙스', brand: 'COS (코스)', price: '150,000원' },
            { category: '신발', name: '미니멀 레더 더비 슈즈', brand: 'HARUTA (하루타)', price: '149,000원' }
          ]
        },
        {
          id: 'm-st-2',
          tag: '#오피스룩',
          title: '싱글 테일러드 셋업 & 코튼 옥스포드 셔츠',
          imageUrl:
            'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=800&q=80',
          reason:
            '각이 살아있는 테일러드 블레이저와 탄탄한 옥스포드 셔츠 조합이 스트레이트 체형 특유의 단정하고 신뢰감 있는 실루엣을 극대화합니다.',
          items: [
            { category: '아우터', name: '울 블렌드 싱글 2버튼 블레이저', brand: 'SUITSUPPLY', price: '449,000원' },
            { category: '상의', name: '수피마 코튼 버튼다운 셔츠', brand: 'BROOKS BROTHERS', price: '135,000원' },
            { category: '하의', name: '테이퍼드 스트레이트 울 트라우저', brand: 'SOLID HOMME', price: '340,000원' }
          ]
        },
        {
          id: 'm-st-3',
          tag: '#데이트룩',
          title: '클래식 해링턴 블루종 & 셀비지 스트레이트 진',
          imageUrl:
            'https://images.unsplash.com/photo-1488161628813-04466f872be2?auto=format&fit=crop&w=800&q=80',
          reason:
            '허리 라인에 깔끔하게 떨어지는 코튼 블루종과 탄탄한 원단의 생지 데님이 군더더기 없는 세련된 남친룩 비율을 완성합니다.',
          items: [
            { category: '아우터', name: '코튼 트윌 클래식 해링턴 자켓', brand: 'BARACUTA (바라쿠타)', price: '420,000원' },
            { category: '하의', name: '14oz 인디고 셀비지 스트레이트 진', brand: 'A.P.C. (아페쎄)', price: '285,000원' },
            { category: '신발', name: '스웨이드 페니 로퍼', brand: 'BERWICK (버윅)', price: '268,000원' }
          ]
        }
      ]
    },

    WAVE: {
      id: 'WAVE',
      typeName: '웨이브 체형 (슬림·하체 중심형)',
      englishName: 'WAVE TYPE',
      badgeTag: '#웨이브_체형',
      summary:
        '상체가 슬림하고 부드러운 선을 지녔으며 무게 중심이 하체 쪽에 놓인 체형입니다. 상체에 레이어드나 볼륨감 있는 소재로 시선을 끌어올리고, 크롭 기장의 아우터와 하이웨이스트 테이퍼드 팬츠를 매치하면 다리가 훨씬 길고 비율이 살아납니다.',
      metrics: {
        upperLowerRatio: '4.5 : 5.5',
        upperPercent: 45,
        lowerPercent: 55,
        shoulderScore: 70,
        hipScore: 86,
        balanceComment: '슬림 상체 & 하체 중심형 (상체 레이어드 & 숏 아우터 추천)'
      },
      doTips: [
        '허리 위치를 높여 다리를 길어 보이게 하는 크롭 기장의 자켓 및 블루종',
        '슬림한 상체에 입체감을 더해주는 셔츠+니트 레이어드 및 더블 브레스트',
        '밑위 길이가 넉넉하고 발목으로 깔끔하게 떨어지는 하이웨이스트 테이퍼드 팬츠'
      ],
      dontTips: [
        '엉덩이를 길게 덮어 상체가 길어 보이고 다리가 짧아 보이는 롱 코트·롱 티셔츠',
        '상체를 더욱 왜소해 보이게 만드는 깊게 파인 V넥 단독 착용'
      ],
      outfits: [
        {
          id: 'm-wv-1',
          tag: '#데일리룩',
          title: '크롭 워크 자켓 레이어드 & 하이웨이스트 테이퍼드 진',
          imageUrl:
            'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=800&q=80',
          reason:
            '허리선 위에서 딱 떨어지는 숏 자켓과 이너 레이어드가 시선을 상체로 끌어올려 다리 비율을 길고 슬림하게 보정합니다.',
          items: [
            { category: '아우터', name: '코튼 트윌 크롭 워크 블루종', brand: 'ANOTHER OFFICE', price: '198,000원' },
            { category: '상의', name: '헤비 코튼 크루넥 레이어드 티셔츠', brand: 'UNIFORM BRIDGE', price: '45,000원' },
            { category: '하의', name: '하이웨이스트 세미 테이퍼드 데님', brand: 'PLAC (플랙)', price: '139,000원' }
          ]
        },
        {
          id: 'm-wv-2',
          tag: '#오피스룩',
          title: '더블 브레스트 블레이저 & 원턱 테이퍼드 슬랙스',
          imageUrl:
            'https://images.unsplash.com/photo-1593030761757-71fae45fa0e7?auto=format&fit=crop&w=800&q=80',
          reason:
            '앞여밈이 겹쳐지는 더블 브레스트 자켓이 슬림한 흉통에 자연스러운 볼륨을 채워주며, 원턱 슬랙스가 하체 라인을 매끄럽게 정돈합니다.',
          items: [
            { category: '아우터', name: '울 플란넬 더블 브레스트 자켓', brand: 'RING JACKET', price: '680,000원' },
            { category: '상의', name: '파인 메리노 모크넥 니트', brand: 'JOHN SMEDLEY', price: '310,000원' },
            { category: '하의', name: '원턱 하이웨이스트 울 슬랙스', brand: 'CAMBRIDGE MEMBERS', price: '219,000원' }
          ]
        },
        {
          id: 'm-wv-3',
          tag: '#데이트룩',
          title: '케이블 크루넥 니트 & 핀턱 코튼 트라우저',
          imageUrl:
            'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=800&q=80',
          reason:
            '입체적인 짜임의 케이블 니트가 상체에 포근한 볼륨감을 더해주고, 세미 하이웨이스트 팬츠와 턱인 연출로 이상적인 상·하체 비율을 만듭니다.',
          items: [
            { category: '상의', name: '램스울 피셔맨 케이블 크루넥 니트', brand: 'HOWLIN (하울린)', price: '245,000원' },
            { category: '하의', name: '원턱 테이퍼드 코튼 트라우저', brand: 'BESLOW (비슬로우)', price: '109,000원' },
            { category: '신발', name: '클래식 레더 첼시 부츠', brand: 'BERWICK (버윅)', price: '298,000원' }
          ]
        }
      ]
    },

    NATURAL: {
      id: 'NATURAL',
      typeName: '내추럴 체형 (골격·어깨 발달형)',
      englishName: 'NATURAL TYPE',
      badgeTag: '#내추럴_체형',
      summary:
        '어깨 프레임이 넓고 전체적인 골격감이 뚜렷한 모델형 체형입니다. 몸에 꽉 끼는 핏보다는 어깨선이 자연스럽게 떨어지는 드롭 숄더와 러프한 텍스처의 원단, 여유 있는 와이드 팬츠를 매치하면 멋스럽고 세련된 아우라가 극대화됩니다.',
      metrics: {
        upperLowerRatio: '5.1 : 4.9',
        upperPercent: 51,
        lowerPercent: 49,
        shoulderScore: 93,
        hipScore: 76,
        balanceComment: '뚜렷한 골격·넓은 어깨형 (내추럴 숄더 & 와이드 실루엣 추천)'
      },
      doTips: [
        '어깨 봉제선이 자연스럽게 흐르는 래글런 소매 및 세미 오버핏 오버셔츠',
        '넓은 상체 프레임과 균형을 이루는 투턱 와이드 슬랙스 및 퍼티그 팬츠',
        '린넨, 코듀로이, 워싱 코튼, 헤비 울 등 텍스처가 살아있는 내추럴 소재'
      ],
      dontTips: [
        '뚜렷한 골격과 관절이 도드라져 보이는 초밀착 머슬핏이나 스키니 팬츠',
        '광택이 강하고 얇아 골격 굴곡이 그대로 드러나는 새틴·실크 소재'
      ],
      outfits: [
        {
          id: 'm-nt-1',
          tag: '#데일리룩',
          title: '캔버스 오버셔츠 레이어드 & 루즈 퍼티그 팬츠',
          imageUrl:
            'https://images.unsplash.com/photo-1516257984-b1b4d707412e?auto=format&fit=crop&w=800&q=80',
          reason:
            '두께감 있는 코튼 오버셔츠의 여유로운 어깨 라인과 와이드한 퍼티그 팬츠가 내추럴 체형 특유의 듬직한 골격감을 가장 멋스럽게 소화합니다.',
          items: [
            { category: '아우터', name: '코튼 캔버스 포켓 오버셔츠', brand: 'CARHARTT WIP', price: '168,000원' },
            { category: '상의', name: '헤비웨이트 워싱 코튼 티셔츠', brand: 'ANOTHER OFFICE', price: '49,000원' },
            { category: '하의', name: '백사틴 루즈 스트레이트 퍼티그 팬츠', brand: 'ORSLOW (오어슬로우)', price: '269,000원' }
          ]
        },
        {
          id: 'm-nt-2',
          tag: '#오피스룩',
          title: '래글런 발마칸 코트 & 딥 투턱 와이드 슬랙스',
          imageUrl:
            'https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?auto=format&fit=crop&w=800&q=80',
          reason:
            '어깨 각을 부드럽게 감싸주는 래글런 소매 아우터와 여유 있게 떨어지는 투턱 와이드 슬랙스가 세련된 비즈니스 캐주얼 실루엣을 완성합니다.',
          items: [
            { category: '아우터', name: '울 개버딘 래글런 발마칸 코트', brand: 'DRAW FIT (드로우핏)', price: '269,000원' },
            { category: '상의', name: '브러시드 코튼 릴렉스드 셔츠', brand: 'POTTERY (포터리)', price: '149,000원' },
            { category: '하의', name: '딥 투턱 릴렉스드 와이드 슬랙스', brand: 'INSILENCE MEN', price: '129,000원' }
          ]
        },
        {
          id: 'm-nt-3',
          tag: '#데이트룩',
          title: '드롭숄더 부클 니트 & 코듀로이 와이드 팬츠',
          imageUrl:
            'https://images.unsplash.com/photo-1534030347209-467a5b0ad3e6?auto=format&fit=crop&w=800&q=80',
          reason:
            '내추럴 체형에 가장 잘 어울리는 입체적 질감의 울 니트와 굵은 골의 코듀로이 팬츠 조합으로 부드럽고 감각적인 분위기를 연출합니다.',
          items: [
            { category: '상의', name: '알파카 블렌드 드롭숄더 니트', brand: 'COOR (쿠어)', price: '138,000원' },
            { category: '하의', name: '8웨일 코듀로이 세미 와이드 팬츠', brand: 'STUDIO NICHOLSON', price: '390,000원' },
            { category: '신발', name: '스웨이드 왈라비 부츠', brand: 'CLARKS ORIGINALS', price: '218,000원' }
          ]
        }
      ]
    }
  }
};

// 성별 원클릭 샘플 모델 데이터 (여성 3종 / 남성 3종)
export const SAMPLE_MODELS_BY_GENDER = {
  FEMALE: [
    {
      id: 'f-sample-1',
      label: '스트레이트형 (탄탄 밸런스)',
      subLabel: '균형 잡힌 상·하체 비율',
      targetBodyType: 'STRAIGHT',
      uri: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=700&q=80'
    },
    {
      id: 'f-sample-2',
      label: '역삼각형 (어깨 프레임)',
      subLabel: '시원한 어깨 프레임 강조형',
      targetBodyType: 'INVERTED_TRIANGLE',
      uri: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=700&q=80'
    },
    {
      id: 'f-sample-3',
      label: '웨이브형 (하체 볼륨·슬림)',
      subLabel: '슬림 상체 & 곡선 하체형',
      targetBodyType: 'WAVE',
      uri: 'https://images.unsplash.com/photo-1581044777550-4cfa60707c03?auto=format&fit=crop&w=700&q=80'
    }
  ],
  MALE: [
    {
      id: 'm-sample-1',
      label: '스트레이트형 (입체 상체)',
      subLabel: '입체적 상체 & 균형 핏',
      targetBodyType: 'STRAIGHT',
      uri: 'https://images.unsplash.com/photo-1617137968427-85924c800a22?auto=format&fit=crop&w=700&q=80'
    },
    {
      id: 'm-sample-2',
      label: '웨이브형 (슬림·하체중심)',
      subLabel: '슬림 상체 & 숏 아우터 핏',
      targetBodyType: 'WAVE',
      uri: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=700&q=80'
    },
    {
      id: 'm-sample-3',
      label: '내추럴형 (골격·넓은어깨)',
      subLabel: '넓은 어깨 & 와이드 실루엣',
      targetBodyType: 'NATURAL',
      uri: 'https://images.unsplash.com/photo-1516257984-b1b4d707412e?auto=format&fit=crop&w=700&q=80'
    }
  ]
};

// 기존 하위 호환 샘플
export const SAMPLE_MODELS = SAMPLE_MODELS_BY_GENDER.FEMALE;

// 스타일 카테고리 확장 ('선호 스타일 없음' 추가)
export const TPO_OPTIONS = [
  '선호 스타일 없음',
  '캐주얼',
  '스트릿',
  '힙합',
  '미니멀',
  '데일리',
  '출근/면접',
  '데이트',
  '하객룩',
];

// 1. 퍼스널 컬러 옵션 데이터
export const PERSONAL_COLOR_OPTIONS = [
  {
    id: 'spring_warm',
    name: '봄 웜톤',
    badge: '🌷 화사하고 생기있는 톤',
    desc: '피치, 코랄, 라이트 베이지 등 따뜻하고 화사한 고명도/중채도 컬러가 피부를 가장 맑게 살려줍니다.',
    swatches: ['#FF7F50', '#F4A460', '#FFE4B5', '#FFF8DC'],
    bestColors: ['코랄 핑크', '피치 베이지', '라이트 웜아이보리', '허니 골드'],
    avoidColor: '탁한 차콜이나 쿨그레이는 피하고, 화사한 웜톤 이너를 받쳐입으세요.',
  },
  {
    id: 'summer_cool',
    name: '여름 쿨톤',
    badge: '🌊 청량하고 부드러운 톤',
    desc: '스카이블루, 라벤더, 애쉬그레이 등 푸른빛이 감도는 소프트한 파스텔톤이 세련되고 이지적인 무드를 완성합니다.',
    swatches: ['#B0E0E6', '#E6E6FA', '#D8BFD8', '#E2E8F0'],
    bestColors: ['스카이 블루', '소프트 라벤더', '페일 그레이', '로즈 더스트'],
    avoidColor: '노란빛이 강한 머스타드나 카멜보다는 차가운 그레이/블루 계열을 추천합니다.',
  },
  {
    id: 'autumn_warm',
    name: '가을 웜톤',
    badge: '🍁 깊이있고 고급스러운 어스톤',
    desc: '카키, 머스타드, 브릭 레드, 브라운 등 그윽하고 풍부한 자연의 흙빛 컬러가 고급스러운 분위기를 연출합니다.',
    swatches: ['#8B4513', '#556B2F', '#D2691E', '#C29B38'],
    bestColors: ['딥 올리브 카키', '브릭 레드', '카멜 브라운', '웜 머스타드'],
    avoidColor: '창백한 쿨블루나 형광 계열 대신 채도가 낮고 따뜻한 톤온톤을 유지하세요.',
  },
  {
    id: 'winter_cool',
    name: '겨울 쿨톤',
    badge: '❄️ 선명하고 시크한 모노톤',
    desc: '퓨어 블랙, 스노우 화이트, 딥 버건디, 로얄 블루 등 강렬한 대비감과 도시적인 시크함이 가장 잘 어울립니다.',
    swatches: ['#1A202C', '#800020', '#FFFFFF', '#1E3A8A'],
    bestColors: ['퓨어 블랙', '스노우 화이트', '딥 버건디', '코발트 블루'],
    avoidColor: '애매한 탁색이나 노란빛 브라운보다는 흑백 대비 및 포인트 비비드 컬러를 매치하세요.',
  },
];

// 2. 보완하고 싶은 체형 고민 옵션 데이터 (글자 튀어나옴 방지 최적화 레이블 및 '보완 고민 없음' 추가)
export const BODY_COVER_OPTIONS = [
  {
    id: 'none',
    label: '보완 고민 없음',
    badge: '이상적 밸런스',
    icon: '✨',
    fitRecommendation: '기본 레귤러/슬림/와이드 자유 연출',
    desc: '상하체 비율이 이미 균형을 이루어, 체형 왜곡 없이 옷 본연의 실루엣과 고급스러운 소재감을 살려 연출합니다.',
  },
  {
    id: 'legs',
    label: '하체/골반 보완',
    badge: '하체 슬림 핏',
    icon: '👖',
    fitRecommendation: '드레이프 세미와이드 & A라인 실루엣',
    desc: '골반과 허벅지 라인을 여유롭게 타고 흐르는 세미와이드 팬츠를 매치하고, 상의에 포인트를 주어 시선을 위로 분산시킵니다.',
  },
  {
    id: 'shoulder',
    label: '좁은 어깨 보완',
    badge: '어깨 프레임 확장',
    icon: '👔',
    fitRecommendation: '어깨 패드 테일러드 자켓 & 가로 스트라이프',
    desc: '자연스러운 숄더 패드가 내장된 자켓이나 드롭숄더 상의로 어깨 너비를 시각적으로 +3cm 확장합니다.',
  },
  {
    id: 'belly',
    label: '복부/허리 커버',
    badge: '복부 라인 분할',
    icon: '👕',
    fitRecommendation: '하이웨이스트 & 언턱 루즈핏 셔츠',
    desc: '허리를 조이지 않는 루즈핏 상의와 오픈 카디건으로 복부를 입체적으로 자연스럽게 커버합니다.',
  },
  {
    id: 'skinny',
    label: '마른 체형 보완',
    badge: '입체 볼륨 업',
    icon: '🧥',
    fitRecommendation: '헤비웨이트 원단 & 3단 레이어링 기법',
    desc: '탄탄한 두께감의 원단과 레이어드 코디로 전체적인 신체 볼륨감을 안정적으로 더합니다.',
  },
  {
    id: 'height',
    label: '키/비율 보완',
    badge: '다리 길이 극대화',
    icon: '📐',
    fitRecommendation: '숏/크롭 자켓 & 하이라이즈 팬츠',
    desc: '숏 기장 아우터와 하이라이즈 팬츠를 매칭해 다리가 시각적으로 5cm 더 길어 보이게 연출합니다.',
  },
];

// 3. 추위 / 더위 체질 민감도 옵션 (기온 보정 엔진)
export const COLD_HEAT_SENSITIVITY = [
  {
    id: 'cold',
    level: -3,
    label: '추위 많이 탐',
    icon: '🥶',
    badge: '체감 -3°C 보정',
    guide: '남들보다 추위에 취약하여, 실제 기온보다 3°C 낮게 계산해 목을 감싸는 이너와 보온성 아우터를 우선 매칭합니다.',
  },
  {
    id: 'normal',
    level: 0,
    label: '보통 체질',
    icon: '⚖️',
    badge: '표준 기온 기준',
    guide: '기상청 표준 기온을 기준으로 정석 레이어링과 밸런스 좋은 두께감의 룩을 추천합니다.',
  },
  {
    id: 'hot',
    level: 3,
    label: '더위 많이 탐',
    icon: '🥵',
    badge: '체감 +3°C 보정',
    guide: '열과 땀이 많아 실제 기온보다 3°C 높게 계산해 통기성 좋은 얇은 이너와 가벼운 아우터 위주로 추천합니다.',
  },
];

// 4. 부족한 캡슐 옷장 아이템 제휴 쇼핑 추천 데이터
export const MISSING_CAPSULE_ITEMS = {
  '선호 스타일 없음': {
    itemTitle: '클래식 세미와이드 슬랙스 & 릴렉스드 화이트 셔츠',
    category: '올라운더 에센셜 캡슐',
    whyNeed: '특정 스타일에 구애받지 않고 출근, 데일리, 주말 모임 어디에나 매치 가능한 가장 완벽한 기본 아이템입니다.',
    expandCount: '15가지 이상의 올웨더 룩',
    price: '42,000원 (제휴 최저가 혜택)',
    searchQuery: '세미와이드 슬랙스 화이트 셔츠',
  },
  스트릿: {
    itemTitle: '헤비 코튼 오버사이즈 화이트 롱슬리브',
    category: '기본 에센셜 이너',
    whyNeed: '현재 스트릿 코디의 완성도는 88%입니다. 탄탄한 넥라인의 화이트 롱슬리브가 레이어드 밑단으로 2~3cm만 노출되면 스트릿 감성과 색감 분할이 완벽해집니다!',
    expandCount: '8가지 이상의 스트릿/캐주얼 룩',
    price: '28,900원 (제휴 할인 15% 적용)',
    searchQuery: '오버사이즈 화이트 롱슬리브 티셔츠',
  },
  힙합: {
    itemTitle: '빈티지 워시드 와이드 카고 데님 팬츠',
    category: '에센셜 볼륨 하의',
    whyNeed: '힙합 무드의 핵심인 볼드한 하체 볼륨감이 부족합니다. 이 와이드 카고 팬츠 하나만 있으면 가지고 계신 모든 후드와 맨투맨에 즉시 Y2K 힙합 핏이 완성됩니다!',
    expandCount: '10가지 이상의 힙합/오버핏 룩',
    price: '54,000원 (무신사 단독 특가)',
    searchQuery: '와이드 카고 데님 팬츠',
  },
  캐주얼: {
    itemTitle: '프리미엄 릴렉스핏 옥스포드 화이트 셔츠',
    category: '만능 캡슐 아이템',
    whyNeed: '지금 가진 옷들과 가장 잘 어울릴 만한 \'기본 화이트 셔츠\'가 없네요. 이 아이템 하나만 있으면 단품, 니트 이너, 자켓 이너로 7가지 코디가 더 가능해요!',
    expandCount: '7가지 이상의 데일리/캐주얼 룩',
    price: '39,000원 (제휴 최저가 혜택)',
    searchQuery: '릴렉스핏 옥스포드 화이트 셔츠',
  },
  미니멀: {
    itemTitle: '미니멀 소가죽 스퀘어토 첼시 부츠',
    category: '실루엣 완성 슈즈',
    whyNeed: '미니멀 룩의 끝은 깔끔한 발끝 라인입니다. 스퀘어토 첼시 부츠가 슬랙스 밑단을 유려하게 받아주어 키가 5cm 더 커 보이는 미니멀 실루엣을 완성합니다.',
    expandCount: '6가지 미니멀/셋업 룩',
    price: '89,000원 (제휴 무료배송)',
    searchQuery: '미니멀 스퀘어토 첼시부츠',
  },
  데일리: {
    itemTitle: '세미와이드 원턱 클래식 슬랙스 (차콜/블랙)',
    category: '데일리 만능 팬츠',
    whyNeed: '어떤 상의와도 매치 가능한 원턱 슬랙스가 추가되면, 출근부터 주말 데이트까지 옷장 활용도가 200% 증가합니다.',
    expandCount: '9가지 데일리/출근 룩',
    price: '42,000원 (네이버 최저가 연동)',
    searchQuery: '세미와이드 원턱 슬랙스',
  },
  '출근/면접': {
    itemTitle: '링클프리 프리미엄 드레스 셔츠 (스카이블루)',
    category: '비즈니스 필수템',
    whyNeed: '다림질 걱정 없는 구김 방지 셔츠 하나로 어떤 슬랙스나 블레이저와도 깔끔하고 신뢰감 넘치는 인상을 연출할 수 있습니다.',
    expandCount: '5가지 오피스/포멀 룩',
    price: '36,000원 (제휴 특가)',
    searchQuery: '링클프리 드레스 셔츠',
  },
  데이트: {
    itemTitle: '소프트 파인 울 라운드넥 니트 (에크루/베이지)',
    category: '포근한 남친/여친룩 필수템',
    whyNeed: '부드러운 색감의 파인 울 니트는 얼굴 톤을 화사하게 밝혀주며, 코트나 패딩 속 이너로 데이트 룩의 정석을 완성합니다.',
    expandCount: '7가지 데이트/주말 룩',
    price: '49,000원 (제휴사 단독)',
    searchQuery: '파인 울 라운드넥 니트',
  },
  하객룩: {
    itemTitle: '미니멀 가죽 슬림 스퀘어 버클 벨트',
    category: '비율 완성 악세서리',
    whyNeed: '단정한 셋업 룩에서 허리 라인을 정돈해 주는 클래식 가죽 벨트가 상하체 황금비율을 시각적으로 또렷하게 잡아줍니다.',
    expandCount: '12가지 포멀/하객 코디',
    price: '24,000원 (제휴 할인)',
    searchQuery: '소가죽 스퀘어 버클 벨트',
  },
};

// ============================================================================
// 5. 가상의 나 (Virtual Avatar) & 3D 가상 피팅룸 프리셋 데이터
// ============================================================================
export const AVATAR_CONFIG = {
  SKIN_TONES: [
    { id: 'pale', name: '페일 쿨톤', color: '#FDDFD0', border: '#E7BEAD' },
    { id: 'natural', name: '내추럴 웜톤', color: '#F4CEB4', border: '#DCAC8E' },
    { id: 'sand', name: '탠 샌드', color: '#DEAC89', border: '#C08D69' },
    { id: 'bronze', name: '딥 브론즈', color: '#A97552', border: '#8A5836' },
  ],
  BUILDS: [
    { id: 'SLIM', label: '슬림형', sub: '호리호리한 일자 실루엣', shoulderMultiplier: 0.9, waistMultiplier: 0.88, hipMultiplier: 0.9 },
    { id: 'STANDARD', label: '표준 밸런스', sub: '가장 이상적인 황금비', shoulderMultiplier: 1.0, waistMultiplier: 1.0, hipMultiplier: 1.0 },
    { id: 'ATHLETIC', label: '탄탄/머슬', sub: '어깨·가슴 발달형 실루엣', shoulderMultiplier: 1.15, waistMultiplier: 0.96, hipMultiplier: 1.02 },
    { id: 'CURVE', label: '볼륨/골격', sub: '골반 및 하체 볼륨 실루엣', shoulderMultiplier: 0.98, waistMultiplier: 0.94, hipMultiplier: 1.14 },
  ],
  HAIRSTYLES: {
    FEMALE: [
      { id: 'f_bob', name: '보브 단발', icon: '💇‍♀️', length: 'short' },
      { id: 'f_wave', name: '내추럴 웨이브', icon: '👩‍🦱', length: 'medium' },
      { id: 'f_straight', name: '롱 스트레이트', icon: '👩', length: 'long' },
      { id: 'f_pony', name: '포니테일', icon: '👱‍♀️', length: 'tied' },
    ],
    MALE: [
      { id: 'm_dandy', name: '댄디 컷', icon: '💇‍♂️', length: 'medium' },
      { id: 'm_part', name: '애즈 가르마', icon: '👨', length: 'parted' },
      { id: 'm_crop', name: '크롭 컷', icon: '🧑', length: 'short' },
      { id: 'm_leaf', name: '리프 장발', icon: '👱‍♂️', length: 'long' },
    ],
  },
  HAIR_COLORS: [
    { id: 'black', name: '내추럴 블랙', hex: '#1C1917' },
    { id: 'dark_brown', name: '다크 브라운', hex: '#451A03' },
    { id: 'ash_brown', name: '애쉬 브라운', hex: '#785947' },
    { id: 'gold_blonde', name: '밀크 블론드', hex: '#D7A768' },
  ],
  FITTING_ITEMS: {
    FEMALE: {
      TOPS: [
        { id: 'f_t1', name: '파인 울 V넥 니트', color: '#1E3A8A', typeName: 'V넥 니트' },
        { id: 'f_t2', name: '스퀘어넥 블라우스', color: '#F8FAFC', typeName: '블라우스' },
        { id: 'f_t3', name: '슬림핏 골지 터틀넥', color: '#18181B', typeName: '터틀넥' },
        { id: 'f_t4', name: '테일러드 크롭 자켓', color: '#78350F', typeName: '크롭 자켓' },
      ],
      BOTTOMS: [
        { id: 'f_b1', name: '하이웨이스트 와이드 슬랙스', color: '#334155', typeName: '와이드 슬랙스' },
        { id: 'f_b2', name: '스트레이트 생지 데님', color: '#1D4ED8', typeName: '스트레이트 진' },
        { id: 'f_b3', name: '플리츠 A라인 스커트', color: '#B45309', typeName: '플리츠 스커트' },
        { id: 'f_b4', name: '미니멀 센터프레스 팬츠', color: '#0F172A', typeName: '슬랙스' },
      ],
      SHOES: [
        { id: 'f_s1', name: '스퀘어 토 레더 로퍼', color: '#1E293B', typeName: '로퍼' },
        { id: 'f_s2', name: '청키 솔 레더 스니커즈', color: '#F1F5F9', typeName: '스니커즈' },
        { id: 'f_s3', name: '미들 힐 펌프스', color: '#991B1B', typeName: '힐' },
      ],
    },
    MALE: {
      TOPS: [
        { id: 'm_t1', name: '오버핏 옥스포드 셔츠', color: '#BAE6FD', typeName: '옥스포드 셔츠' },
        { id: 'm_t2', name: '헤비 코튼 스웨트셔츠', color: '#475569', typeName: '맨투맨' },
        { id: 'm_t3', name: '테일러드 싱글 블레이저', color: '#0F172A', typeName: '블레이저' },
        { id: 'm_t4', name: '알파카 라운드 니트', color: '#B45309', typeName: '라운드 니트' },
      ],
      BOTTOMS: [
        { id: 'm_b1', name: '투턱 세미와이드 슬랙스', color: '#1E293B', typeName: '와이드 슬랙스' },
        { id: 'm_b2', name: '클래식 스트레이트 데님', color: '#2563EB', typeName: '스트레이트 진' },
        { id: 'm_b3', name: '와이드 카고 팬츠', color: '#3F3F46', typeName: '카고 팬츠' },
        { id: 'm_b4', name: '테이퍼드 치노 팬츠', color: '#D97706', typeName: '치노 팬츠' },
      ],
      SHOES: [
        { id: 'm_s1', name: '미니멀 소가죽 첼시 부츠', color: '#0F172A', typeName: '부츠' },
        { id: 'm_s2', name: '레트로 클래식 스니커즈', color: '#F8FAFC', typeName: '스니커즈' },
        { id: 'm_s3', name: '플레인 토 더비 슈즈', color: '#334155', typeName: '더비 슈즈' },
      ],
    },
  },
};

