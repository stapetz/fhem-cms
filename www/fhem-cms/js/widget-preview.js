import { createWidgetElement } from './widget-factory.js';

const source = reading => ({device:'Vorschau', reading});
const energyReadings = Object.fromEntries(
  ['pv','home','grid','battery','soc','status','hour','day','month','year','total'].map(key => [key, source(key)]));
const yieldReadings = Object.fromEntries(
  ['hour','day','month','year','total'].map(key => [key, source(key)]));

export const WIDGET_PREVIEWS = {
  thermostat: ['Zeigt Ist- und Solltemperatur, Betriebsart, Feuchtigkeit, Batterie und Ventile. Sensoren und Set-Befehle können getrennten Geräten zugeordnet werden.',
    {device:'Vorschau',readings:{actual:'temperature',target:'desiredTemperature',valve:'pct'}}],
  'fhem-value': ['Zeigt ein ausgewähltes Reading mit optionaler Einheit, Titel und Symbol. Der Wert wird bei verfügbaren Live-Daten aktualisiert.',
    {device:'Vorschau',reading:'temperature',unit:'°C'}],
  'smart-card': ['Zeigt einen Sensorwert mit optionalem Symbol, Einheit und Quelle. Die Karte liest Daten und führt keine Gerätebefehle aus.',
    {variant:'sensor',device:'Vorschau',reading:'temperature',unit:'°C',icon:'demo'}],
  'contact-card': ['Zeigt den zugeordneten Zustand eines Fenster- oder Türkontakts. Nicht eindeutig zugeordnete Werte bleiben unbekannt.',
    {variant:'contact',device:'Vorschau',reading:'contact'}],
  'battery-card': ['Zeigt bekannte Batteriezustände oder einen belegten Prozentwert. Mehrdeutige Spannungswerte werden nicht als Ladestand geraten.',
    {variant:'battery',device:'Vorschau',reading:'batteryPercent'}],
  'device-status-card': ['Zeigt bekannte Geräte- und Erreichbarkeitszustände als Symbol und Text. Unbekannte Werte werden nicht als erreichbar ausgegeben.',
    {variant:'device-status',device:'Vorschau',reading:'Activity'}],
  'climate-card': ['Zeigt Temperatur und Luftfeuchtigkeit anhand der gewählten Readings. Ungültige oder fehlende Messwerte bleiben erkennbar.',
    {variant:'climate',device:'Vorschau',reading:'temperature',humidityReading:'humidity'}],
  'cover-card': ['Zeigt die Position einer Beschattung und bietet Auf, Stopp, Ab sowie einen Positionsregler. Die Befehle müssen am Gerät verfügbar sein.',
    {variant:'cover',device:'Vorschau',reading:'pct',positionCommand:'pct',upCommand:'up',stopCommand:'stop',downCommand:'down'}],
  'fhem-switch': ['Schaltet ein Gerät mit den gewählten An- und Aus-Befehlen. Ein zugeordnetes Reading zeigt den bestätigten Zustand.',
    {device:'Vorschau',reading:'state',on:'on',off:'off',showLabel:true,label:'Licht'}],
  'light-card': ['Zeigt den Zustand eines zugeordneten Lichts und schaltet es mit den gewählten Befehlen. Das Symbol folgt dem erkannten Zustand.',
    {variant:'light',device:'Vorschau',reading:'state',on:'on',off:'off',showLabel:true}],
  'fhem-button': ['Führt beim Betätigen einen konfigurierten Gerätebefehl aus. Ein Schaltergebnis wird ohne eigenes Statusreading nicht bestätigt.',
    {device:'Vorschau',command:'on',showLabel:true,label:'Start'}],
  'fhem-html': ['Zeigt frei gestaltete HTML-Inhalte mit optionalen FHEM-Readings und Bedingungen. Inhalte und Platzhalter werden vor der Darstellung geprüft.',
    {devices:[],html:'<p>Eigene Anzeige</p><p>Temperatur: 21,5 °C</p>'}],
  'fhem-clock': ['Zeigt die aktuelle Uhrzeit und optional Datum oder Wochentag. Darstellung und Format lassen sich im Widgetdialog auswählen.',
    {style:'digital',showDate:true,showWeekday:true}],
  'fhem-slideshow': ['Zeigt ausgewählte Bilder oder einen Asset-Ordner als Slideshow. Reihenfolge, Bildanpassung und automatische Wiedergabe sind einstellbar.',
    {source:{mode:'files',ids:[],order:'manual'},fit:'cover',background:'transparent',
      autoplay:true,interval:10,transition:'fade',arrows:true,dots:false}],
  'fhem-icon': ['Zeigt ein Symbol entsprechend dem gewählten Readingwert. Für bekannte Werte lassen sich Symbole und Farben ausdrücklich zuordnen.',
    {device:'Vorschau',reading:'state',states:[{value:'on',icon:'demo'}]}],
  'fhem-table': ['Zeigt mehrere Readings eines oder verschiedener Geräte in einer Tabelle. Jede Zeile kann einen eigenen Namen und eine Einheit erhalten.',
    {rows:[{device:'Vorschau',reading:'temperature',label:'Temperatur',unit:'°C'},
      {device:'Vorschau',reading:'humidity',label:'Luftfeuchte',unit:'%'}]}],
  'fhem-slider': ['Stellt einen numerischen Gerätewert über einen Schieberegler ein. Der Bereich folgt dem angebotenen oder ausdrücklich konfigurierten Set-Befehl.',
    {device:'Vorschau',command:'pct',reading:'pct'}],
  'fhem-gauge': ['Zeigt ein numerisches Reading als Balken oder Halbkreis. Wertebereich, Einheit und Farben lassen sich im Dialog festlegen.',
    {device:'Vorschau',reading:'pct',style:'semicircle',min:0,max:100,colorStart:'#0a84ff',colorEnd:'#30d158',unit:'%'}],
  'fhem-light': ['Schaltet ein Licht und zeigt nur die zugeordneten Helligkeits-, Farb- und Preset-Steuerungen. Verfügbare Befehle hängen vom Gerät ab.',
    {device:'Vorschau',reading:'state',on:'on',off:'off',onValue:'on',offValue:'off',
      controls:{brightness:{reading:'brightness',command:'brightness'},
        rgb:{reading:'rgb',command:'rgb'},colorTemp:{reading:'color_temp',command:'color_temp'},
        preset:{reading:'preset',command:'preset'}}}],
  'fhem-select': ['Wählt einen Gerätewert aus den angebotenen Optionen. Das zugeordnete Reading zeigt die aktuelle Auswahl, soweit verfügbar.',
    {device:'Vorschau',command:'mode',reading:'mode',mode:'dropdown'}],
  'fhem-chart': ['Zeigt den zeitlichen Verlauf eines geloggten Readings. Zeitraum und Einheit helfen bei der Einordnung der historischen Werte.',
    {device:'Vorschau',reading:'temperature',unit:'°C'}],
  'fhem-graph': ['Vergleicht mehrere historische Datenreihen als Linien, Stapel oder Tortendiagramm. Zeitraum, Aggregation und Reihen sind konfigurierbar.',
    {chartType:'line',aggregation:'last',range:'24h',granularity:'auto',
      series:[{device:'Vorschau',reading:'temperature',label:'Temperatur',source:'auto',color:'#3b82f6'},
        {device:'Vorschau',reading:'humidity',label:'Luftfeuchte',source:'auto',color:'#f59e0b'}]}],
  'network-map': ['Zeigt bekannte Netzwerkgeräte und bestätigte Verbindungen. Ein manueller Scan oder eine verknüpfte FRITZ!Box können Daten ergänzen.', {}],
  'fhem-calllist': ['Zeigt Anrufe aus einem zugeordneten Gerät mit Status, Kontakt, Zeitpunkt und Dauer. Spalten und Anzahl sind einstellbar.',
    {device:'Vorschau',limit:5,columns:['state','party','timestamp','duration']}],
  'fhem-solarflow': ['Zeigt den aktuellen Energiefluss zwischen Solaranlage, Haus, Netz und Speicher. Quellen und Vorzeichen werden ausdrücklich zugeordnet.',
    {device:'Vorschau',readings:{pv:'pv',home:'home',grid:'grid',battery:'battery',soc:'soc'}}],
  'fhem-solar-energy': ['Zeigt Energiefluss und Erträge mehrerer Solaranlagen. Leistung, Speicher und Ertragswerte können aus verschiedenen Readings stammen.',
    {readings:energyReadings,sections:[{label:'Dach',readings:yieldReadings}]}],
  'fhem-volvoconnect': ['Zeigt Fahrzeugzustand und verfügbare VolvoConnect-Readings. Welche Informationen und Aktionen erscheinen, hängt vom verbundenen Fahrzeug ab.',
    {device:'Vorschau',showGallery:false}],
  weather: ['Zeigt aktuelle Wetterdaten und eine mehrtägige Vorhersage. Quelle, Standort und zusätzliche Messwerte können zugeordnet werden.',
    {config:{dataSource:'fhem_dwd',device:'Vorschau',forecastDays:3,showCurrentDetails:true}}],
  'system-monitor': ['Zeigt FHEM-Erreichbarkeit, Systemwerte und Status-Readings von Log-Devices. Fehlende Quellen werden nicht automatisch angelegt.',
    {systemDevice:'Vorschau'}],
  'sat-receiver': ['Zeigt einen ENIGMA2-Livestream mit aktueller Sendung und einblendbarer Receiversteuerung. Die Wiedergabe benötigt einen unterstützten Browser.',
    {device:'Vorschau'}],
  'battery-overview': ['Zeigt erkannte Batterie-Readings mit Status und belegtem Ladestand. Einzelne Geräte und Readings lassen sich ausblenden.', {}],
  'reading-group': ['Gruppiert Klima, Solar/Energie, bestätigte Schalter, markierte Lampen oder eine FHEM-Gruppe nach Gerät. Readings lassen sich gezielt auswählen.',
    {topic:'temperature',layout:'tiles',showGraphs:false}],
  text: ['Zeigt einen formatierten Textbaustein mit optionalen FHEM-Platzhaltern. Inhalte und Darstellung können im Editor bearbeitet werden.',
    {html:'<h2>Willkommen</h2><p>Ein eigener Textbaustein.</p>'}],
  'fhem-container': ['Ordnet andere Widgets in benannten Inhaltsflächen an. Reihenfolge und Darstellung der enthaltenen Widgets lassen sich bearbeiten.',
    {showTitle:true}],
  'fhem-link': ['Öffnet eine CMS-Seite oder einen konfigurierten Link über eine gestaltbare Kachel. Beschriftung und Ziel lassen sich zuordnen.',
    {links:[{id:'one',kind:'internal',page:'start',text:'Details',textPosition:'above',
      showText:true,target:'self',grid:{col:1,row:1,w:6,h:3}}]}],
};

const readings = {state:'on',contact:'open',batteryPercent:'75',Activity:'alive',temperature:'21.5',desiredTemperature:'22',humidity:'48',pct:'40',mode:'eco',
  brightness:'128',rgb:'FCFFE3',color_temp:'300',preset:'2',
  pv:'2500',home:'1000',grid:'1000',battery:'500',soc:'65',status:'OK',
  hour:'1.2',day:'12',month:'120',year:'1200',total:'12345',state_batteryChargeLevel:'83',
  state_electricRange:'320',state_chargingStatus:'DONE',vehicle_descriptions_model:'Volvo EX40'};
for (let index = 1; index <= 5; index++) Object.assign(readings, {
  [`${index}-state`]:'=>',[`${index}-name`]:'Beispiel',
  [`${index}-timestamp`]:'24.11.26 12:00',[`${index}-duration`]:'00:01',
});
const snapshots = new Map([['Vorschau',[{name:'Vorschau',readings,
  sets:'on:noArg off:noArg up:noArg stop:noArg down:noArg pct:slider,0,1,100 brightness:colorpicker,BRI,0,1,255 rgb:colorpicker,RGB color_temp:colorpicker,CT,153,1,500 preset:selectnumbers,0,1,15,0,lin mode:eco,comfort'}]]]);
const icon = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"%3E%3Ccircle cx="16" cy="16" r="10" fill="%23f59e0b"/%3E%3C/svg%3E';
const now = Math.floor(Date.now() / 1000);
const services = {
  listAllDevices: async () => snapshots.get('Vorschau'),
  assetAction: async request => {
    if (request.op !== 'list') throw new Error('Assetänderungen sind in der Vorschau gesperrt');
    return {token:'0'.repeat(64),folders:[],assets:[],totalBytes:0,
      policy:{types:{},imageBytes:1,documentBytes:1,totalBytes:1}};
  },
  pages:[{id:'start',title:'Start'}],
  iconUrl:() => icon,
  systemMonitorDevices: async () => [
    {name:'Vorschau', alias:'FHEM-Rechner', type:'SYSMON', readings:{
      fhemuptime_text:'2 Tage', loadavg:'0.3 0.4 0.5', ram:'Belegt: 2 GB', ram_used:'2048', cpu_temp:'45'}},
    {name:'LogDB', type:'DbLog', readings:{state:'connected'}},
  ],
  systemLogSizes: async () => ({checkedAt:now, items:[
    {name:'global', type:'FHEM', bytes:1048576, modifiedAt:now},
  ]}),
  logReadings: async () => ({source:'dblog',readings:['ram_used','cpu_temp'],warnings:[]}),
  history:async (device, reading) => ({points: reading === 'humidity'
    ? [[now-7200,35],[now-5400,40],[now-3600,38],[now-1800,43],[now,48]]
    : [[now-7200,19],[now-5400,19.5],[now-3600,20.8],[now-1800,20.2],[now,21.5]],
    summary: reading === 'humidity' ? {last:48,average:40.8} : {last:21.5,average:20.2}}),
  weather:async () => ({source:'fhem_dwd',stationName:'Beispiel',updatedAt:new Date().toISOString(),
    current:{timestamp:new Date().toISOString(),temp:21,humidity:48,windSpeed:12,condition:'cloudy',icon:'cloudy'},
    alerts:[],hourly:[],daily:[{date:new Date().toISOString(),tempMin:14,tempMax:22,precipitationSum:1,
      precipitationProbabilityMax:20,icon:'cloudy'}]}),
};

export function createWidgetPreview(type, title) {
  const preview = WIDGET_PREVIEWS[type];
  if (!preview) throw new Error(`Widget-Vorschau fehlt: ${type}`);
  const [description, fields] = preview;
  const storedType = ['contact-card', 'battery-card', 'device-status-card', 'climate-card', 'cover-card'].includes(type)
    ? 'smart-card' : type === 'light-card' ? 'fhem-switch' : type;
  const config = {id:'preview',type:storedType,title,...structuredClone(fields)};
  const element = createWidgetElement(config, services, snapshots, true);
  if (type === 'sat-receiver') element.data = [{name:'Vorschau',type:'ENIGMA2',
    readings:{servicename:'Das Erste HD',eventtitle:'Aktuelle Sendung',eventtitle_next:'Nächste Sendung'},
    sets:'channelUp:noArg channelDown:noArg volumeUp:noArg volumeDown:noArg mute:on,off toggle:noArg'}];
  if (type === 'network-map') element.data = {example:true,devices:[
    {id:'router',name:'Router',ip:'192.168.1.1',role:'gateway',state:'online'},
    {id:'access-point',name:'Access Point',ip:'192.168.1.2',role:'ap',state:'online',parentId:'router'},
    {id:'fhem',name:'FHEM-Server',ip:'192.168.1.10',role:'server',state:'online',parentId:'router'},
    {id:'camera',name:'Kamera',ip:'192.168.1.30',role:'camera',state:'unknown',parentId:'access-point',connectionType:'wlan'},
  ]};
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  return {element, description};
}
