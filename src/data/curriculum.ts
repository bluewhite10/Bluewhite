import type {
  AssessmentQuestion,
  CoursePlan,
  IndustryPartner,
  ScreenDemoStep,
  SlideItem,
  TalentCandidate,
} from '../types';

export const COURSE_PLANS: CoursePlan[] = [
  {
    id: 'central',
    code: 'OPÇÃO A',
    name: 'Acesso à Central BLUEWHITE',
    duration: 'Acesso Imediato',
    priceMtLabel: '500 MT (Taxa de Entrada)',
    priceUsdLabel: '$8 USD',
    requiresSchoolCert: false,
    specialty: 'Noções Básicas, Informática e Segurança',
    workloadHours: 60,
    summary:
      'Libera acesso imediato à plataforma, Professores de IA e cursos de noções básicas (Informática, Atendimento, Segurança Industrial e Preparação Profissional).',
    deliverables: [
      'Professores de IA 24h por voz e texto',
      'Informática prática e atendimento ao cliente',
      'Segurança Industrial e preparação para emprego',
    ],
  },
  {
    id: 'rapido',
    code: 'OPÇÃO B',
    name: 'Cursos Profissionais Rápidos',
    duration: '3 a 6 Meses',
    priceMtLabel: '1.000 MT/mês',
    priceUsdLabel: '$16 USD/mês',
    requiresSchoolCert: false,
    specialty: 'Operações Administrativas e Informática Aplicada',
    workloadHours: 240,
    summary:
      'Formação prática específica voltada para o mercado de trabalho imediato, com testes semanais e Certificado Oficial verificável.',
    deliverables: [
      'Aulas diárias em slides leves e gravações de tela',
      'Avaliações práticas semanais corrigidas por IA',
      'Certificado Oficial BLUEWHITE com QR Code',
    ],
  },
  {
    id: 'tecnico',
    code: 'OPÇÃO C',
    name: 'Técnico Médio em Industrialização',
    duration: '12 a 18 Meses',
    priceMtLabel: '2.250 MT/mês',
    priceUsdLabel: '$35 USD/mês',
    requiresSchoolCert: true,
    specialty: 'Técnico Médio em Manutenção Industrial',
    workloadHours: 1200,
    summary:
      'Formação industrial completa (Eletricidade, Manutenção, Automação, Segurança no Trabalho e Controle de Qualidade) com alocação prioritária em fábricas.',
    deliverables: [
      'Eletricidade industrial, PLC e manutenção preventiva',
      'Segurança no Trabalho e Controle de Qualidade',
      'Alocação prioritária em fábricas da sua região',
    ],
  },
  {
    id: 'faculdade',
    code: 'OPÇÃO D',
    name: 'Faculdade / Ensino Superior',
    duration: '3 a 4 Anos',
    priceMtLabel: '3.500 MT/mês',
    priceUsdLabel: '$55 USD/mês',
    requiresSchoolCert: true,
    specialty: 'Licenciatura em Gestão Industrial e Engenharia Aplicada',
    workloadHours: 3200,
    summary:
      'Graduação completa com aulas diárias, tutoria contínua por IA, avaliações semestrais e Diploma Superior reconhecido.',
    deliverables: [
      'Aulas diárias híbridas com tutoria académica 24h',
      'Avaliações semestrais e projeto prático regional',
      'Diploma Superior com registo e validação digital',
    ],
  },
];

export const MOZAMBIQUE_PRESETS = [
  {
    label: 'Maputo Cidade (KaMpfumo / Polana)',
    lat: -25.9692,
    lng: 32.5732,
    bairro: 'Polana Cimento',
    distrito: 'KaMpfumo',
    provincia: 'Maputo Cidade',
  },
  {
    label: 'Matola / Beluluane (Zona Industrial)',
    lat: -25.9885,
    lng: 32.3825,
    bairro: 'Beluluane',
    distrito: 'Boane / Matola',
    provincia: 'Maputo Província',
  },
  {
    label: 'Beira (Sofala)',
    lat: -19.8436,
    lng: 34.8389,
    bairro: 'Ponta Gêa',
    distrito: 'Beira',
    provincia: 'Sofala',
  },
  {
    label: 'Nampula / Nacala',
    lat: -15.1165,
    lng: 39.2666,
    bairro: 'Muhala',
    distrito: 'Nampula',
    provincia: 'Nampula',
  },
];

export const CLASSROOM_SLIDES: SlideItem[] = [
  {
    id: 'slide-1',
    stepNumber: 1,
    title: 'Segurança e Inspeção de Painel Elétrico Industrial',
    summary:
      'Antes de tocar em qualquer equipamento numa fábrica ou oficina, confirmamos o bloqueio de energia (LOTO) e verificamos o uso correto dos EPIs.',
    keyPoints: [
      '1. Verifique luvas isolantes, óculos de proteção e calçado dielétrico.',
      '2. Confirme que o disjuntor principal está na posição DESLIGADO (0).',
      '3. Teste ausência de tensão com multímetro calibrado antes de iniciar.',
    ],
    imageUrl: '/src/assets/images/course_industrial_maintenance_1797461705130.jpg',
    narrationScript:
      'Bem-vindo ao Módulo 1. Antes de abrir qualquer painel elétrico industrial, aplicamos três passos simples de segurança: primeiro, vestir luvas e óculos de proteção; segundo, desligar o disjuntor principal; terceiro, confirmar com o multímetro que não existe corrente elétrica no circuito.',
  },
  {
    id: 'slide-2',
    stepNumber: 2,
    title: 'Leitura Prática de Folhas de Cálculo e Controlo Diário',
    summary:
      'Aprenda a registar a produção diária, controlar entradas de stock e enviar relatórios simples no computador ou telemóvel.',
    keyPoints: [
      '1. Cada linha representa um turno ou equipamento verificado no dia.',
      '2. Use a função SOMA automática para evitar erros manuais de contagem.',
      '3. Guarde o ficheiro com a data do dia para auditoria rápida da chefia.',
    ],
    imageUrl: '/src/assets/images/course_digital_literacy_1797461704003.jpg',
    narrationScript:
      'No Módulo 2, vamos organizar o registo diário no computador sem complicações. Cada linha da tabela mostra um equipamento verificado. Com a fórmula SOMA, o próprio programa calcula os totais sem precisar de calculadora.',
  },
  {
    id: 'slide-3',
    stepNumber: 3,
    title: 'Atendimento Profissional e Comunicação na Empresa',
    summary:
      'Boas práticas para comunicar ocorrências de manutenção, atender clientes e trabalhar em equipa com clareza e respeito.',
    keyPoints: [
      '1. Cumprimente sempre pelo nome e fale de forma pausada e objetiva.',
      '2. Ao relatar uma avaria, indique: local exato, hora e o que observou.',
      '3. Confirme o entendimento com o colega antes de encerrar a tarefa.',
    ],
    imageUrl: '/src/assets/images/hero_bluewhite_learning_1797461703331.jpg',
    narrationScript:
      'No Módulo 3, treinamos a comunicação clara no ambiente de trabalho. Sempre que reportar uma avaria ao supervisor, diga exatamente três informações: onde ocorreu, a que horas notou e qual foi o sinal observado.',
  },
];

export const SCREEN_DEMO_STEPS: ScreenDemoStep[] = [
  {
    id: 'demo-1',
    timeLabel: '00:00 – 01:15',
    title: 'Passo 1: Selecionar Escala de Tensão (V~)',
    instruction: 'Rode o seletor central do multímetro para 600V corrente alternada (AC) antes de medir o quadro.',
    cursorX: 34,
    cursorY: 48,
    highlightLabel: 'Seletor 600V AC',
    panelReading: '000.0 V AC',
  },
  {
    id: 'demo-2',
    timeLabel: '01:15 – 02:40',
    title: 'Passo 2: Verificar Relé de Proteção Térmica',
    instruction: 'Observe o indicador verde no módulo PLC e verifique se o botão de rearme está nivelado.',
    cursorX: 66,
    cursorY: 36,
    highlightLabel: 'Indicador PLC Nominal',
    panelReading: '230.4 V · NORMAL',
  },
  {
    id: 'demo-3',
    timeLabel: '02:40 – 04:10',
    title: 'Passo 3: Registar Leitura na Planilha de Turno',
    instruction: 'Introduza o valor medido na coluna B da planilha e clique em "Gravar Registo do Dia".',
    cursorX: 74,
    cursorY: 74,
    highlightLabel: 'Botão Gravar Registo',
    panelReading: 'REGISTO GUARDADO',
  },
];

export const DAILY_QUIZ_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'q1',
    question: 'Qual é o primeiro passo obrigatório antes de realizar manutenção dentro de um quadro elétrico industrial?',
    options: [
      'Limpar os cabos com pano húmido imediatamente',
      'Desligar o disjuntor principal, bloquear e testar ausência de tensão com multímetro',
      'Abrir a porta do quadro e tocar nos fusíveis para sentir a temperatura',
    ],
    correctIndex: 1,
  },
  {
    id: 'q2',
    question: 'Ao registar os dados do turno numa planilha de controlo, qual é a vantagem de usar a fórmula automática SOMA?',
    options: [
      'Evita erros manuais de cálculo e atualiza os totais instantaneamente',
      'Apaga automaticamente os registos da semana passada',
      'Desliga o computador quando o turno termina',
    ],
    correctIndex: 0,
  },
  {
    id: 'q3',
    question: 'Que três informações essenciais deve incluir ao comunicar uma avaria ao supervisor?',
    options: [
      'Apenas a sua opinião pessoal sem detalhes técnicos',
      'O local exato, a hora observada e o sintoma identificado no equipamento',
      'Somente o nome do fabricante da máquina',
    ],
    correctIndex: 1,
  },
];

export const WEEKLY_EXAM_QUESTIONS: AssessmentQuestion[] = [
  ...DAILY_QUIZ_QUESTIONS,
  {
    id: 'q4',
    question: 'Num painel PLC industrial, quando o indicador luminoso passa para vermelho intermitente com falha térmica, o técnico deve:',
    options: [
      'Forçar o arranque repetidamente até o motor voltar a rodar',
      'Isolar a alimentação, inspecionar sobrecarga mecânica/elétrica e registar no relatório',
      'Retirar a lâmpada indicadora para não incomodar a linha',
    ],
    correctIndex: 1,
  },
];

export const INDUSTRY_PARTNERS: IndustryPartner[] = [
  {
    id: 'ind-beluluane',
    name: 'Parque Industrial de Beluluane / Metalúrgica Sul',
    sector: 'Metalurgia e Automação Industrial',
    roleNeeded: 'Técnico Médio em Manutenção Industrial',
    targetPlanId: 'tecnico',
    bairro: 'Beluluane',
    distrito: 'Boane',
    provincia: 'Maputo Província',
    lat: -26.0185,
    lng: 32.3522,
  },
  {
    id: 'ind-matola',
    name: 'Indústria Alimentar & Moageira da Matola',
    sector: 'Processamento Alimentar e Logística',
    roleNeeded: 'Operador Administrativo e Controlo de Qualidade',
    targetPlanId: 'rapido',
    bairro: 'Machava',
    distrito: 'Matola',
    provincia: 'Maputo Província',
    lat: -25.9331,
    lng: 32.4734,
  },
  {
    id: 'ind-beira',
    name: 'Terminal Logístico do Porto da Beira',
    sector: 'Operações Portuárias e Manutenção',
    roleNeeded: 'Técnico Médio em Manutenção Industrial',
    targetPlanId: 'tecnico',
    bairro: 'Munhava',
    distrito: 'Beira',
    provincia: 'Sofala',
    lat: -19.8305,
    lng: 34.8421,
  },
  {
    id: 'ind-nacala',
    name: 'Fábrica de Cimentos e Energia de Nacala',
    sector: 'Construção Pesada e Engenharia',
    roleNeeded: 'Gestor de Operações Industriais',
    targetPlanId: 'faculdade',
    bairro: 'Mocone',
    distrito: 'Nacala-Porto',
    provincia: 'Nampula',
    lat: -14.5422,
    lng: 40.6728,
  },
];

export const INITIAL_TALENT_POOL: TalentCandidate[] = [
  {
    uid: 'talent-armando-matola',
    displayName: 'Armando Mucavel',
    planId: 'tecnico',
    specialty: 'Técnico Médio em Manutenção Industrial',
    bairro: 'Liberdade',
    distrito: 'Matola',
    provincia: 'Maputo Província',
    lat: -25.9622,
    lng: 32.4589,
    examAverage: 88,
    attendanceRate: 94,
    certified: true,
    certificateCode: 'BW-2026-MAT881',
  },
  {
    uid: 'talent-celina-maputo',
    displayName: 'Celina Mondlane',
    planId: 'rapido',
    specialty: 'Operações Administrativas e Informática Aplicada',
    bairro: 'Polana Cimento',
    distrito: 'KaMpfumo',
    provincia: 'Maputo Cidade',
    lat: -25.9692,
    lng: 32.5732,
    examAverage: 91,
    attendanceRate: 96,
    certified: true,
    certificateCode: 'BW-2026-MAP912',
  },
  {
    uid: 'talent-mateus-boane',
    displayName: 'Mateus Sitoe',
    planId: 'tecnico',
    specialty: 'Técnico Médio em Manutenção Industrial',
    bairro: 'Matola Rio',
    distrito: 'Boane',
    provincia: 'Maputo Província',
    lat: -26.0342,
    lng: 32.3911,
    examAverage: 84,
    attendanceRate: 89,
    certified: true,
    certificateCode: 'BW-2026-BOA847',
  },
  {
    uid: 'talent-rosa-beira',
    displayName: 'Rosa Chissano',
    planId: 'tecnico',
    specialty: 'Técnico Médio em Manutenção Industrial',
    bairro: 'Ponta Gêa',
    distrito: 'Beira',
    provincia: 'Sofala',
    lat: -19.8436,
    lng: 34.8389,
    examAverage: 86,
    attendanceRate: 92,
    certified: true,
    certificateCode: 'BW-2026-BEI863',
  },
];

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}
