import { parseDiscreteSetCommands } from '../../www/fhem-cms/js/select-commands.js';
import { WIZARD_ADAPTER_VERSION } from '../../www/fhem-cms/js/wizard-widget-registry.js';

export const wizardSelectAdapter = {
  version:WIZARD_ADAPTER_VERSION, type:'fhem-select', priority:3, gridHeight:() => 3,
  bento:() => ({columns:3,minWidth:140,minHeight:140,height:180,stretchable:true}),
  suggest:device => {
    const command = parseDiscreteSetCommands(device.sets).find(entry => entry.command === 'mode');
    if (!command || !command.values.includes(device.readings?.mode)) return [];
    return [{type:'fhem-select',device:device.name,title:'Betriebsart',label:'Betriebsart',
      reading:'mode',command:'mode'}];
  },
  fields:suggestion => ({device:suggestion.device,reading:suggestion.reading,
    command:suggestion.command,mode:'dropdown'}),
};
