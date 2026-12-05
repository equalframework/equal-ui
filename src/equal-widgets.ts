import Widget from "./widgets/Widget";

import WidgetBoolean from "./widgets/WidgetBoolean";
import WidgetDate from "./widgets/WidgetDate";
import WidgetTime from "./widgets/WidgetTime";
import WidgetDateTime from "./widgets/WidgetDateTime";
import WidgetInteger from "./widgets/WidgetInteger";
import WidgetFloat from "./widgets/WidgetFloat";
import WidgetString from "./widgets/WidgetString";
import WidgetSecret from "./widgets/WidgetSecret";
import WidgetText from "./widgets/WidgetText";
import WidgetJson from "./widgets/WidgetJson";
import WidgetLink from "./widgets/WidgetLink";
import WidgetSelect from "./widgets/WidgetSelect";
import WidgetFile from "./widgets/WidgetFile";
import WidgetImage from "./widgets/WidgetImage";
import WidgetOne2Many from "./widgets/WidgetOne2Many";
import WidgetMany2One from "./widgets/WidgetMany2One";
import WidgetMany2Many from "./widgets/WidgetMany2Many";
import WidgetLabel from "./widgets/WidgetLabel";
import WidgetPdf from "./widgets/WidgetPdf";
import WidgetUpload from "./widgets/WidgetUpload";
import WidgetSignature from "./widgets/WidgetSignature";
import WidgetSignaturePkcs from "./widgets/WidgetSignaturePkcs";

import { View, Layout } from "./equal-lib";

import { TranslationService } from "./equal-services";
import { Domain, Clause, Condition } from "./Domain";

class WidgetFactory {

    /*
    Widgets are based on final type either ORM types or special View types
    widgets support two modes : view & edit, and are responsible for rendering accordingly

    A widget has a type, a mode and a value (displayed according to type and  mode)
    and also holds decorator info: a label and a helper (optional).

    The widgets are associated with layout items that have their own type, such as fields, labels, buttons, etc.
    Widgets linked to elements other than fields have an ID that allows for a connection with the parent view and additional information like help and translation.

    config: {
        id:
        helper:
        view:
        domain:
    }

    */


    /**
     * Widget factory : maps type guessed from model and view schema with a specific widget.
     * @param type
     * @param value
     */
    public static getWidget(layout: Layout, type: string, label: string, value: any = null, config:any = {}): Widget {

        switch(type) {
            case 'boolean':
                return new WidgetBoolean(layout, label, value, config);
            case 'date':
                return new WidgetDate(layout, label, value, config);
            case 'time':
                return new WidgetTime(layout, label, value, config);
            case 'datetime':
                return new WidgetDateTime(layout, label, value, config);
            case 'one2many':
                return new WidgetOne2Many(layout, label, value, config);
            case 'many2one':
                return new WidgetMany2One(layout, label, value, config);
            case 'many2many':
                return new WidgetMany2Many(layout, label, value, config);
            case 'select':
                return new WidgetSelect(layout, label, value, config);
            case 'integer':
                return new WidgetInteger(layout, label, value, config);
            case 'float':
                return new WidgetFloat(layout, label, value, config);
            case 'link':
                return new WidgetLink(layout, label, value, config);

            // #temp - tests
            case 'signature':
                return new WidgetSignaturePkcs(layout, label, value, config);

            // #deprecated - `file` shouldn't be used as type - use `binary`
            case 'file':
            case 'binary':
                if(config.hasOwnProperty('usage') && config.usage.substring(0, 5) == 'image') {
                    if(config.usage.includes('.signature')) {
                        return new WidgetSignature(layout, label, value, config);
                    }
                    return new WidgetImage(layout, label, value, config);
                }
                return new WidgetFile(layout, label, value, config);
            case 'pdf':
                return new WidgetPdf(layout, label, value, config);
            case 'upload':
                return new WidgetUpload(layout, label, value, config);
            case 'label':
                return new WidgetLabel(layout, label, value, config);
            case 'text':
                return new WidgetText(layout, label, value, config);
            case 'json':
                return new WidgetJson(layout, label, value, config);
            case 'secret':
                return new WidgetSecret(layout, label, value, config);
            case 'string':
                if(config.hasOwnProperty('usage') && config.usage.substring(0, 5) == 'color') {
                    // WidgetSelect with predefined std colors
                    config.values = [
                        'lavender',         // light purple
                        'antiquewhite',     // light beige
                        'moccasin',         // light orange
                        'lightpink',        // soft pink
                        'lightgreen',       // light green
                        'paleturquoise',    // soft teal
                        'lightblue',        // light blue
                        'thistle',          // light mauve/grey
                        'honeydew',         // very pale green
                        'mistyrose',        // very light pink
                        'peachpuff',        // pale peach
                        'palegoldenrod',    // soft yellow
                        'plum',             // soft violet
                        'darkkhaki',        // deep yellow-green
                        'gainsboro',        // soft grey
                        'rosybrown',        // muted rose
                        'darkseagreen',     // deeper green
                        'steelblue',        // deep blue-grey
                        'indianred',        // soft strong red
                        'slateblue',        // vibrant purple-blue
                    ];
                    return new WidgetSelect(layout, label, value, config);
                }
            default:
                return new WidgetString(layout, label, value, config);
        }
    }

    /**
     * #todo - complete the list + handle as Usage object
     *
     * @param usage_str
     * @param default_type
     */
    public static getTypeFromUsage(usage_str: string, default_type: string) {
        let result = default_type;
        let [usage, length] = usage_str.split(":");
        if(usage === 'text/json' || usage.indexOf('text/json.') === 0) {
            return 'json';
        }
        if(usage.includes('text/plain') && length && parseInt(length) <= 255) {
            usage = 'text/plain.short';
        }
        if(usage.indexOf('password') === 0) {
            usage = 'password';
        }
        else if(usage.indexOf('secret') === 0) {
            usage = 'secret';
        }
        switch(usage) {
            case 'password':
            case 'secret':
                result = 'secret';
                break;
            case 'date':
            case 'date/short':
            case 'date/medium':
            case 'date/plain':
            case 'date/plain.short':
            case 'date/plain.short.day':
            case 'date/plain.medium':
                result = 'date';
                break;
            case 'datetime':
            case 'datetime/plain':
            case 'datetime/plain.short':
            case 'datetime/short':
            case 'datetime/full':
            case 'date/time.short':
            case 'date/time.medium':
            case 'date/time.full':
                result = 'datetime';
                break;
            case 'time/plain':
            case 'time/plain.short':
                result = 'time';
                break;
            case 'text/plain.short':
                result = 'string';
                break;
            // #deprecated - string/text should not be used
            case 'string/text':
            case 'text/plain':
            case 'text/plain.small':
            case 'text/plain.medium':
            case 'text/plain.long':
            case 'text/html':
            case 'text/html.small':
            case 'text/html.medium':
            case 'text/html.long':
            case 'markup/html':
                result = 'text';
                break;
            case 'url':
            case 'uri/url':
            case 'uri/url.absolute':
            case 'uri/url.relative':
                result = 'link';
                break;
            case 'image':
            case 'image/gif':
            case 'image/png':
            case 'image/jpeg':
                // binary alt
                result = 'file';
                break;
        }
        return result;
    }

    /**
     * Generates a widget config based on a layout item (from View schema).
     *
     * @param {View}    view            View field
     * @param {string}  field           Field name.
     * @param {any}     translation     View translation map.
     * @param {any}     model_fields    Associative array mapping fields with their model definition.
     * @param {string}  view_fields     Associative array mapping fields with their view definition.
     * @return {}                       Returns a widget configuration object.
     */
    public static getWidgetConfig(view: View, field: string, translation: any, model_fields: any, view_fields: any): any {
        console.debug('Widget::getWidgetConfig for field ' + field, view.getName(), model_fields, view_fields);

        let config: any = {
            widget_type: 'field'
        };

        let item = view_fields[field];

        if(!model_fields || !model_fields.hasOwnProperty(field)) {
            return null;
        }

        let def = model_fields[field];

        let label = (item.hasOwnProperty('label')) ? item.label : field;

        if(def.hasOwnProperty('label')) {
            label = def.label;
        }

        // #todo - handle help and relay to Context
        let helper = (item.hasOwnProperty('help')) ? item.help : ( (def.hasOwnProperty('help')) ? def['help'] : '' );
        let description = (item.hasOwnProperty('description')) ? item.description : ( (def.hasOwnProperty('description')) ? def['description'] : '' );

        // #todo - this should be done for the whole config (@see notes below)
        if(def.hasOwnProperty('usage')) {
            config.usage = def.usage;
        }
        // #memo - Widget overloads the Model
        if(item.widget?.usage ?? null) {
            // overload config with widget config, if any
            config.usage = item.widget.usage;
        }

        // #todo - checks def.type against allowed values ['boolean','integer','float','string','date','time','datetime','file','binary','many2one','one2many','many2many','computed']
        if(!def.hasOwnProperty('type')) {
            // we shouldn't end up here : malformed schema
            console.warn('ERROR - malformed schema for field ' + field);
            return config;
        }

        let type = view.getModel().getFinalType(field) ?? def.type;
        if(config.hasOwnProperty('usage')) {
            type = this.getTypeFromUsage(config.usage, type);
            console.debug('retrieved type from usage: ' + type);
        }

        // #memo - type can still be overridden through `config = {...config, ...item.widget}`  (@see below)
        config.type = type;

        if(def.hasOwnProperty('foreign_object')) {
            config.foreign_object = def.foreign_object;
        }

        if(def.hasOwnProperty('foreign_field')) {
            config.foreign_field = def.foreign_field;
        }

        if(def.hasOwnProperty('selection')) {
            config.selection = def.selection;
            config.type = 'select';
            config.values = this.getNormalizedSelection(translation, field, config.selection);
        }
        config.field = field;
        config.visible = true;
        // #memo - ready property is set to true during the 'feed' phase
        config.ready = false;
        config.title = TranslationService.resolve(translation, 'model', [], field, label, 'label');
        config.description = TranslationService.resolve(translation, 'model', [], field, description, 'description');

        config.readonly = (view.getPurpose() === 'create')
            ? false
            : (def.hasOwnProperty('readonly') ? def.readonly : (item.hasOwnProperty('readonly') ? item['readonly'] : false));

        let default_align: string = (item.field != 'id' && (config.type == 'integer' || config.type == 'float' || config.type == 'time')) ? 'right' : 'left';
        // default align is left, unless for integer fields (with an exception for 'id' field - which, by convention, should be first column)
        config.align = item.hasOwnProperty('align') ? item.align : default_align;
        if((config.usage ?? '') == 'icon') {
            config.align = 'center';
        }
        config.sortable = (item.hasOwnProperty('sortable') && item.sortable);

        // only 'list' and 'form' are supported for widgets
        config.layout = (view.getType() == 'list') ? 'list' : 'form';
        config.lang = view.getLang();
        config.locale = view.getLocale();

        // #todo - this appears to be done too late and prevents forcing the usage in the views (see workaround above)
        // (previously assigned type, based on usage is therefore subject to change)
        if(item.hasOwnProperty('widget')) {
            // overload config with widget config, if any
            config = {...config, ...item.widget};
        }

        // A view can make a field required, but cannot relax a requirement
        // imposed by the model definition.
        config.required = def.required === true
            || item.required === true
            || item.widget?.required === true;

        if(def.hasOwnProperty('visible')) {
            config.visible = def.visible;
        }

        if(item.hasOwnProperty('visible')) {
            config.visible = item.visible;
        }

        // convert visible property to string
        config.visible = JSON.stringify(config.visible);

        // for relational fields, we need some additional values
        if(['one2many', 'many2one', 'many2many'].indexOf(config.type) > -1) {
            // handle view based on type, parent view, or custom 'view' / 'view_id' attributes (overriding)
            // `view_id` is the canonical attribute and takes precedence over the legacy `view` attribute.
            let view_id = (typeof config.view_id === 'string' && config.view_id.length > 0)
                ? config.view_id
                : ((typeof config.view === 'string' && config.view.length > 0) ? config.view : ('list.' + view.getName()));
            let parts = view_id.split(".", 2);
            let view_type = (parts.length > 1) ? parts[0] : 'list';
            let view_name = (parts.length > 1) ? parts[1] : parts[0];

            // handle custom domain according to object schema and view schema (overriding), if any
            let def_domain = (def.hasOwnProperty('domain')) ? def['domain'] : [];
            let view_domain = (config.hasOwnProperty('domain')) ? config['domain'] : [];

            let domain = new Domain(def_domain);
            domain.merge(new Domain(view_domain));

            config = {...config,
                entity: def['foreign_object'],
                view_type: view_type,
                view_name: view_name,
                original_domain: domain.toArray(),
                has_action_create: true,
                has_action_open: true,
                has_action_select: true
            };

            if(config.hasOwnProperty('header')) {
                if(config.header === false) {
                    config.has_action_create = false;
                    config.has_action_open = false;
                    config.has_action_select = false;
                }
                else if(config.header.hasOwnProperty('actions')) {
                    if(config.header.actions === false) {
                        config.has_action_create = false;
                        config.has_action_open = false;
                        config.has_action_select = false;
                    }
                    else {
                        if(config.header.actions.hasOwnProperty('ACTION.CREATE')) {
                            config.has_action_create = config.header.actions['ACTION.CREATE'];
                        }
                        if(config.header.actions.hasOwnProperty('ACTION.OPEN')) {
                            config.has_action_open = config.header.actions['ACTION.OPEN'];
                        }
                        if(config.header.actions.hasOwnProperty('ACTION.SELECT')) {
                            config.has_action_select = config.header.actions['ACTION.SELECT'];
                        }
                    }
                }
            }

        }
        console.debug('WidgetFactory::getWidgetConfig result for field ' + field, config, model_fields, view_fields);
        return config;
    }

    public static getNormalizedSelection(translation: any, field: string, selection: any) {
        let translated = TranslationService.resolve(translation, 'model', [], field, selection, 'selection');
        let values = translated;
        // normalize translation map
        if(Array.isArray(translated)) {
            // convert array to a Map (original values as keys and translations as values)
            values = {};
            for(let i = 0, n = selection.length; i < n; ++i) {
                values[selection[i]] = translated[i];
            }
        }
        return values;
    }
}

export { WidgetFactory, Widget }
