import { $ } from "../jquery-lib";
import { UIHelper } from '../material-lib';
import { Widget, WidgetFactory } from "../equal-widgets";
import { Layout, LayoutInterface } from './Layout';
import { TranslationService, ApiService, EnvService } from "../equal-services";
import { Domain, Clause, Condition, Reference } from "../Domain";
import { evaluateConditionalValue } from "../ConditionalValue";
import moment from 'moment/moment.js';

export class LayoutList extends Layout {

    // max counter, to compute the width that must be allocated to the contols/actions columns
    private max_visible_controls: number = 0;
    private drag_and_drop_enabled: boolean = true;

    public async init() {
        console.debug('LayoutList::init');
        try {
            // initialize the layout
            this.layout();
        }
        catch(err) {
            console.warn('LayoutList::init - Something went wrong ', err);
        }
    }

    // refresh layout
    // this method is called in response to parent View `onchangeModel` method
    public async refresh(full: boolean = false) {
        console.debug('LayoutList::refresh');

        // also re-generate the layout
        if(full) {
            console.debug('LayoutList::refresh - `full` option : emptying $layout');
            this.$layout.empty();
            this.layout();
        }
        else {
            // unselect all
            $('td:first-child', this.$layout.find('tbody')).each( (i:number, elem:any) => { $('input[type="checkbox"]', elem).prop('checked', false) });
            this.$layout.find('thead').find('th:first-child').find('input').trigger('refresh');
        }

        // feed layout with current Model
        let objects = await this.view.getModel().get();
        console.debug('LayoutList::layout - fetched objects', objects);
        await this.feed(objects);
        console.debug('LayoutList::layout - finished feed()');
    }

    public loading(loading: boolean) {
        let $elem = this.$layout.find('.table-wrapper');
        let $loader = $elem.find('.table-loader');

        if(loading) {
            $loader.show();
        }
        else {
            $loader.hide();
        }
    }

    public setDragAndDropEnabled(enabled: boolean) {
        this.drag_and_drop_enabled = enabled;

        if(!this.$layout) {
            return;
        }

        const $tbody = this.$layout.find('tbody').first();
        if(!$tbody.length || !$tbody.data('ui-sortable')) {
            return;
        }

        $tbody.sortable(enabled ? 'enable' : 'disable');
    }

    protected layout() {
        console.debug('LayoutList::layout()');
        // create table

        // we define a tree structure according to MDC pattern
        let $elem = $('<div/>').addClass('table-wrapper').css({"width": "100%"})
        let $container = $('<div/>').css({"width": "100%"}).appendTo($elem);

        console.debug('LayoutList::layout() - created table-wrapper');
        this.$layout.append($elem);
        // add spinner
        $container.append( $('<div class="table-loader"> <div class="table-spinner"><div class="spinner__element"></div></div> <div class="table-overlay"></div> </div>') );

        let $table = $('<table/>').css({"width": "100%"}).appendTo($container);
        let $thead = $('<thead/>').appendTo($table);
        let $tbody = $('<tbody/>').appendTo($table);

        // instantiate header row and the first column which contains the 'select-all' checkbox
        let $hrow = $('<tr/>');

        if(this.view.getPurpose() != 'widget' || this.view.getMode() == 'edit') {
            UIHelper.createTableCellCheckbox(this.uuid + 'table-cell', true)
                .appendTo($hrow)
                .find('input')
                .on('click', () => setTimeout( () => this.view.onchangeSelection(this.getSelected()) ) );
        }

        let group_by = this.view.getGroupBy();
        if(group_by.length > 0) {
            let $fold_toggle = $('<th />')
                .addClass('sb-group-cell folded')
                .css({'width': '44px', 'cursor': 'pointer'})
                .append(
                    $('<i/>').addClass('material-icons sb-toggle-button').text('chevron_right')
                );
            $hrow.append( $fold_toggle );

            $fold_toggle.on('click', () => {
                let $tbody = this.$layout.find('tbody');
                let folded = $fold_toggle.hasClass('folded');
                if(folded) {
                    $fold_toggle.removeClass('folded');
                }
                else {
                    $fold_toggle.addClass('folded');
                }
                folded = !folded;
                $tbody.find('.sb-group-row').each( (index: number, elem: any) => {
                    let $this = $(elem);
                    let subfolded = $this.hasClass('folded');
                    if(subfolded != folded) {
                        $this.trigger('click');
                    }
                });
            });
        }

        // create other columns, based on the col_model given in the configuration
        let view_schema = this.view.getViewSchema();
        let translation = this.view.getTranslation();

        let model_fields = this.view.getModelFields();
        let view_fields  = this.view.getViewFields();

        // pre-processing: check columns width consistency
        let item_width_total = 0;

        // consider only visible items
        const width_items = view_schema.layout.items.filter((item: any) => {
            if(!item.hasOwnProperty('value')) {
                return false;
            }
            let field = item.value;
            if(!(model_fields[field] ?? false)) {
                return false;
            }
            let config = WidgetFactory.getWidgetConfig(this.view, field, translation, model_fields, view_fields);
            return !!config && (!config.hasOwnProperty('visible') || (!!config.visible && config.visible !== 'false'));
        });

        // 1) sum total width and items with null width
        for(let item of width_items) {
            // set minimum width to 10%
            let width = 10;
            if(item.hasOwnProperty('width')) {
                width = Math.round(parseInt(item.width, 10) * 100) / 100.0;
                if(width < 10) {
                    width = 10;
                }
            }
            item.width = width;
            item_width_total += width;
        }
        // 2) normalize columns widths (to be exactly 100%)
        if(item_width_total > 0 && item_width_total != 100) {
            let ratio = 100.0 / item_width_total;
            for(let item of width_items) {
                if(item.hasOwnProperty('width')) {
                    item.width *= ratio;
                }
            }
        }

        let first_column: boolean = true;

        for(let item of width_items) {
            if(!item.hasOwnProperty('value')) {
                continue;
            }
            let field = item.value;
            if(!(model_fields[field] ?? false)) {
                continue;
            }
            let config = WidgetFactory.getWidgetConfig(this.view, field, translation, model_fields, view_fields);
            if(!config) {
                continue;
            }
            // ignore non-visible columns
            if(config.hasOwnProperty('visible') && (!config.visible || config.visible === 'false')) {
                continue;
            }
            let width = Math.floor(10 * item.width) / 10;
            let $cell_inner = $('<div/>').append(config.title);
            let $cell = $('<th/>').attr('name', field)
                // #memo - by using css, columns are adapted according to additional columns with fixed width, if any (checkbox & actions)
                .css({width: width + '%'})
                .append($cell_inner)
                .on('click', (event:any) => {
                    let $this = $(event.currentTarget);
                    if($this.hasClass('sortable')) {
                        // unselect all lines
                        $('td:first-child', this.$layout.find('tbody')).each( (i:number, elem:any) => {
                            $('input[type="checkbox"]', elem).prop('checked', false).prop('indeterminate', false);
                        });
                        $thead.find('th:first-child').find('input').trigger('refresh');

                        // wait for handling of sort toggle (table decorator)
                        setTimeout( () => {
                            // change sort field and/or sort order
                            this.view.setOrder(<string> $this.attr('name'));
                            this.view.setSort(<string> $this.attr('data-sort'));
                            this.view.onchangeView();
                        });
                    }
                });
            $cell_inner.css({'text-align': config.align});
            if(config.align == 'right' || config.align == 'center') {
                $cell_inner.css({'padding-right': '16px'});
            }
            if(config.sortable) {
                $cell.addClass('sortable').attr('data-sort', '');
            }
            $hrow.append($cell);
            first_column = false;

        }
        // #memo - action columns is not displayed if its width is null (manually set below according to number of actions)
        let $actions_column = $('<th/>').attr('name', 'actions').css({'text-align': 'right'}).appendTo($hrow);

        $thead.append($hrow);

        if(view_schema.hasOwnProperty('operations')) {
            console.debug(' ');

            let $operations = $('<div>').addClass('table-operations');
            for(let operation in view_schema.operations) {
                let op_descriptor = view_schema.operations[operation];

                let $op_div = $('<div>').addClass('operation');
                let $title = $('<div>').addClass('operation-title').text(operation);
                // $op_div.append($title);
                let $op_row = $('<div>').addClass('operation-row').appendTo($op_div);
                let pos = 0;
                for(let item of width_items) {
                    let width = Math.floor(10 * item.width) / 10;
                    let $cell = $('<div>').addClass('operation-cell mdc-data-table__cell').css({width: width + '%'});
                    if(pos == 0) {
                        let offset = 0;
                        if(this.view.getPurpose() != 'widget' || this.view.getMode() == 'edit') {
                            offset += 44;
                        }
                        if(group_by.length > 0) {
                            offset += 44;
                        }
                        if(offset > 0) {
                            $cell.css({width: 'calc(' + width + '% + ' + offset + 'px)' });
                        }
                    }
                    let field = item.value;
                    if(op_descriptor.hasOwnProperty(field)) {
                        $cell.attr('data-id', 'operation-' + operation + '-' + field);
                        let type: string | null = this.view.getModel().getFinalType(field);
                        if(type && ['float', 'integer', 'time'].indexOf(type) >= 0 && field != 'id') {
                            $cell.css({
                                    'text-align': 'right',
                                    // #memo - value is injected directly in cell (no inner), padding must be 16px + 2px
                                    'padding-right': '18px'
                                });
                        }
                    }
                    else if(pos == 0) {
                        $cell.append($title);
                    }
                    $op_row.append($cell);
                    ++pos;
                }

                $operations.append($op_div);
            }
            $elem.append($operations);
        }

        let count_actions_column_items: number = 0;
        console.debug('LayoutList::layout - testing routes & actions');

        if(view_schema.hasOwnProperty('actions') && view_schema.actions.length) {
            console.debug('LayoutList::layout - adding actions');
            // #memo actions from view_schema.actions that are relative to a single object can be marked with the "inline" property, in such case they are rendered as buttons on each line (see below)
            // otherwise actions are considered global to the view and are displayed in the top right corner (similar to forms)
            // for actions depending on current selection, use  {view_schema}.header.actions
            let $view_actions = this.view.getContainer().find('.sb-view-header-actions-view').first().empty();

            for(let action of view_schema.actions) {
                if(action.hasOwnProperty('inline') && action.inline) {
                    ++count_actions_column_items;
                    continue;
                }
                // do not show action buttons for lists as sub-form (widget)
                if(this.view.getPurpose() === 'widget') {
                    continue;
                }
                let action_title = action.label;
                let translated_action_title = TranslationService.resolve(this.view.getTranslation(), 'view', [this.view.getId(), 'actions'], action.id, action_title);
                if(translated_action_title == action_title) {
                    // no translation found, check default view
                    translated_action_title = TranslationService.resolve(translation, 'view', [this.view.getType() + '.default', 'layout'], action.id, action_title);
                }
                action_title = translated_action_title;
                let $action_button = UIHelper.createButton(this.uuid + '_action-view-' + action.id, action_title, 'outlined');
                $action_button.css({'margin-left': '12px'});
                $view_actions.append($action_button);
                this.decorateActionButton($action_button, action);
            }
        }

        if(view_schema.hasOwnProperty('routes') && view_schema.routes.length) {
            console.debug('LayoutList::layout - adding routes');
            // #memo - only inline routes are supported and handled as actions opening the context given in the route
            for(let route of view_schema.routes) {
                if(route.hasOwnProperty('inline') && route.inline) {
                    ++count_actions_column_items;
                    continue;
                }
            }
        }

        UIHelper.decorateTable($elem, this.getTableViewSchema(view_schema));
    }

    protected async feed(objects: any) {
        console.debug('LayoutList::feed', objects);

        let group_by = this.view.getGroupBy();

        let groups: any = {};

        if(group_by.length > 0) {
            groups = this.feedListGroupObjects(objects, group_by);
        }

        console.debug('LayoutList::feed - groups', groups);

        const user = this.view.getUser();

        let view_schema = this.view.getViewSchema();

        let $tbody = $('<tbody/>');
        let $elem = this.$layout.find('.table-wrapper');
        let $table = $elem.find('table');

        const on_empty = view_schema.on_empty;
        if(objects.length == 0 && on_empty && typeof on_empty === 'object') {
            if(on_empty.hasOwnProperty('context')) {
                await this.view.getContext().getFrame().closeAll();
                this.view.getContext().getFrame().openContext(on_empty.context);
                return;
            }

            const message = (typeof on_empty.message === 'string') ? on_empty.message.trim() : '';
            if(message.length) {
                const colspan = Math.max($table.find('thead tr:first th').length, 1);
                $tbody.append(
                    $('<tr/>')
                        .addClass('sb-view-layout-list-empty-row')
                        .append(
                            $('<td/>')
                                .addClass('mdc-data-table__cell sb-view-layout-list-empty-cell')
                                .attr('colspan', colspan)
                                .append(
                                    $('<div/>')
                                        .addClass('sb-view-layout-list-empty-message')
                                        .text(message)
                                )
                        )
                );
            }
        }

        let stack = (group_by.length == 0) ? [objects] : [groups];

        while(true) {
            if(stack.length == 0) {
                break;
            }

            let group = stack.pop();

            if(!group) {
                break;
            }

            // 'group' is an array of objects: render a row for each object
            if( Array.isArray(group) ) {
                let parent_group_id = '';
                let $previous = $tbody.children().last();
                if($previous && $previous.hasClass('sb-group-row')) {
                    parent_group_id = <string> $previous.attr('data-id');
                }
                for(let object of group) {
                    let count_visible_controls: number = 0;
                    let $row = this.feedListCreateObjectRow(object, parent_group_id);
                    let $actions_cell = $('<td/>').addClass('sb-action-cell').css({'text-overflow': 'unset'});
                    // #inline #action #inline_actions - add actions for single line
                    // #todo - add a disable-overlay on the whole column (to prevent multiple clicks when action is running)

                    if(view_schema.hasOwnProperty('actions')) {
                        for(let action of view_schema.actions) {
                            let visible = true;
                            if(!action.hasOwnProperty('inline') || !action.inline) {
                                visible = false;
                            }
                            else if(action.hasOwnProperty('visible')) {
                                visible = evaluateConditionalValue(action.visible, object, user, {}, this.getEnv());
                            }
                            if(!visible) {
                                continue;
                            }
                            ++count_visible_controls;
                            let action_title = TranslationService.resolve(this.view.getTranslation(), 'view', [this.view.getId(), 'actions'], action.id, action.label);
                            let $action_button = UIHelper.createButton(this.uuid + '_action-view-' + action.id + '-' + object.id, action_title, 'icon', action.icon ?? 'done');
                            $action_button.attr('title', action_title);
                            this.decorateActionButton($action_button, action, object);
                            $actions_cell.append($action_button);
                        }
                    }

                    if(view_schema.hasOwnProperty('routes')) {
                        for(let route of view_schema.routes) {
                            let visible = true;
                            if(!route.hasOwnProperty('inline') || !route.inline) {
                                visible = false;
                            }
                            else if(route.hasOwnProperty('visible')) {
                                visible = evaluateConditionalValue(route.visible, object, user, {}, this.getEnv());
                            }
                            if(!visible) {
                                continue;
                            }
                            ++count_visible_controls;
                            let route_title = TranslationService.resolve(this.view.getTranslation(), 'view', [this.view.getId(), 'routes'], route.id, route.label);
                            let $route_button = UIHelper.createButton(this.uuid + '_action-view-' + route.id + '-' + object.id, route_title, 'icon', route.icon ?? 'done');
                            $route_button.attr('title', route_title);
                            this.decorateRouteButton($route_button, route, object);
                            $actions_cell.append($route_button);
                        }
                    }

                    if(count_visible_controls > this.max_visible_controls) {
                        this.max_visible_controls = count_visible_controls;
                    }

                    $row.append($actions_cell);
                    $tbody.append($row);
                }
            }
            // 'group' is a header line
            else if(group.hasOwnProperty('_is_group')) {
                let $row = this.feedListCreateGroupRow(group, $tbody);
                $row.append($('<td/>'));
                $tbody.append($row);
            }
            // 'group' is a descriptor and needs to be pushed on the stack
            else {
                // #memo - keys must be strings
                let keys = Object.keys(group).sort().reverse();
                for(let key of keys) {
                    // ignore special keys (used for group properties)
                    if(key.charAt(0) == '_') {
                        continue;
                    }
                    // add object or array
                    if(group[key].hasOwnProperty('_data')) {
                        stack.push(group[key]['_data']);
                    }
                    else {
                        stack.push(group[key]);
                    }
                    stack.push({'_is_group': true, ...group[key]});
                }
            }
        }

        $table.find('tbody').remove();

        $table.append($tbody);

        // add operation row, if any
        if(view_schema.hasOwnProperty('operations')) {
            for(let operation_name in view_schema.operations) {
                let descriptor = view_schema.operations[operation_name];

                for(let item of view_schema.layout.items) {

                    if(item.hasOwnProperty('visible') && item.visible == false) {
                        continue;
                    }
                    let op_field = item.value;

                    if(!descriptor.hasOwnProperty(op_field)) {
                        continue;
                    }

                    if(!descriptor[op_field]?.operation) {
                        continue;
                    }

                    const usage: string = descriptor[op_field]?.usage ?? null;

                    let operation = descriptor[op_field]['operation'];
                    if(typeof operation === 'string') {
                        operation = [operation, op_field];
                    }

                    const op_result = this.computeOperation(operation, {
                        _data: objects
                    }, usage);

                    let prefix = descriptor[op_field]?.prefix ?? '';
                    let suffix = descriptor[op_field]?.suffix ?? '';

                    let type: string | null = this.view.getModel().getFinalType(op_field);
                    let value: string = this.formatOperationValue(operation, op_result, 'string', usage);

                    this.$layout
                        .find('[data-id="' + 'operation-' + operation_name + '-' + op_field + '"]')
                        .addClass('computed-operation')
                        .text(prefix + value + suffix);
                }
            }
        }

        // decorate table with MDC styles
        UIHelper.decorateTable($elem, this.getTableViewSchema(view_schema));
        this.refreshFieldMarks();

        // add support for operations, group fold, and drag-n-drop (requires to be present in DOM)
        this.view.isDomReady().then( () => {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    this.decorate(view_schema);
                });
            });
        });
    }

    private async decorate(view_schema: any) {
        const $elem = this.$layout.find('.table-wrapper');
        const $table = $elem.find('table');
        const $tbody = $table.find('tbody');

        // adjust controls column width
        let controls_column_width = 0;

        if(this.max_visible_controls > 0) {
            const $actions_column = this.$layout.find('thead th[name="actions"]');
            controls_column_width = (this.max_visible_controls * 44) + 10;
            // set controls column width according to number of actions
            $actions_column.css({width: controls_column_width + 'px'});
            // always read back the real computed width (handles scrollbar / rounding / constraints)
            controls_column_width = Math.round(
                ($actions_column.get(0) as HTMLElement).getBoundingClientRect().width
            );
        }

        if(view_schema.hasOwnProperty('operations')) {
            let $op_rows: any = $elem.find('.table-operations').first().find('.operation-row');
            for(let $op_row of $op_rows) {
                const $row = $($op_row);
                // 1) if applicable, add a virtual column of same width as controls column in operation rows (to maintain alignment)
                // create the "actions padding" cell only once (feed() may run multiple times)
                let $actionsCell = $row.children('.sb-operation-actions-cell').first();
                if($actionsCell.length === 0) {
                    console.debug('LayoutList::layout - padding width to op_rows', $op_rows);
                    $actionsCell = $('<div/>')
                        .addClass('operation-cell mdc-data-table__cell sb-operation-actions-cell')
                        .css({ 'text-align': 'right' })
                        .appendTo($row);
                }
                // refresh width (it can change depending on number of actions / modes)
                $actionsCell.css({ width: controls_column_width + 'px' });

                // 2) adjust alignment based on related header column
                // "memo - checkbox and chevron, if present, are ignored since they don't have a `name` attribute
                const headerThs = this.$layout.find('thead tr:first th[name]').toArray() as HTMLElement[];

                const $cells = $row.children('.operation-cell');

                $cells.each((i, cell) => {
                    if(!i) {
                        // no X translation for first cell
                        return;
                    }

                    if(cell.classList.contains('sb-operation-actions-cell')) {
                        // skip actions cell
                        return;
                    }

                    (cell as HTMLElement).style.transform = 'translateX(0px)';

                    const th = headerThs[i];

                    if(!th) {
                        // unexpected
                        return;
                    }

                    const delta = Math.round(th.getBoundingClientRect().left - cell.getBoundingClientRect().left);

                    (cell as HTMLElement).style.transform = `translateX(${delta}px)`;

                });
            }
        }

        this.applyGroupFoldState($tbody, this.view.getGroupBy());

        if(this.view.getMode() !== 'edit') {
            $elem.off('_updateOrder');
            if($tbody.data('ui-sortable')) {
                $tbody.sortable('destroy');
            }
            return;
        }

        // handler for reordering through drag n drop
        $elem.off('_updateOrder').on('_updateOrder', (event: any, updates: any[]) => {
            for(let object of updates) {
                // update displayed value of 'order' field (handler will retrieve matching widget)
                this.$layout.find('tr[data-id="' + object.id + '"]').trigger('_setValue', ['order', object.order]);
                // #memo - drag n drop updates the order field directly, without triggering _updatedWidget
                const current_object = this.view.getModel().find(object.id);
                ApiService.update(this.view.getEntity(), [object.id], {order: object.order}, true, this.view.getLang(), {force: true, previous_state: current_object?.state, previous_modified: current_object?.modified});
            }
        });

        // Preserve the requested state if the table was redecorated while inline editing.
        this.setDragAndDropEnabled(this.drag_and_drop_enabled);
    }

    private getTableViewSchema(view_schema: any) {
        if(!view_schema.hasOwnProperty('draggable') || !view_schema.draggable || this.view.getMode() === 'edit') {
            return view_schema;
        }

        return {
            ...view_schema,
            draggable: false
        };
    }

    private feedListGroupObjects(objects: any[], group_by: any[]) {
        let groups: any = {};
        let model_fields = this.view.getModelFields();

        // group objects
        for (let object of objects) {
            const n = group_by.length;
            let parent = groups;
            // #memo - we prepend parent_id to subgroups ids
            let parent_id = '';
            let level = 0;

            for(let i = 0; i < n; ++i) {
                let field, group: any = group_by[i];

                if(typeof group == 'object') {
                    if(!group.hasOwnProperty('field')) {
                        continue;
                    }
                    field = group.field;
                }
                else {
                    field = group;
                }

                let model_def = model_fields[field] ?? null;

                if(!model_def) {
                    console.warn('invalid field or value while grouping object on field ' + field, group, object);
                    continue;
                }

                let key: any = object[field];

                let label: any = key;

                if(key === null || key === undefined || key === '') {
                    console.debug('empty key found for grouping on field ' + field, group, object);
                    key = 'no_value';
                    label = 'empty';
                }

                if(typeof key == 'object' && key.hasOwnProperty('name')) {
                    label = key.name;
                    if(group.hasOwnProperty('order') && key.hasOwnProperty(group.order)) {
                        key = String(key[group.order]).padStart(11, '0');
                    }
                    else {
                        key = key.name;
                    }
                }

                if(['date', 'datetime'].indexOf(model_def['type']) >= 0 || ['date', 'datetime'].indexOf(model_def['result_type']) >= 0) {
                    let usage: string = model_def.usage;
                    if(typeof group == 'object' && group.hasOwnProperty('usage')) {
                        usage = group.usage;
                    }
                    label = moment(key).format(this.getMomentFormatFromUsage(usage));
                    key = moment(key).format('YYYY-MM-DD');
                }
                else if(model_def['type'] == 'integer' || model_def['result_type'] == 'integer') {
                    // special case for int representing month
                    if(model_def.hasOwnProperty('usage') && model_def.usage == 'date/month') {
                        // convert ISO8601 month (1-12) to js month  (0-11)
                        key = parseInt(key) - 1;
                        label = moment().month(key).format('MMMM');
                        key = String(key).padStart(2, '0');
                    }
                }
                else if(typeof key === 'string') {
                    // remove special chars (to prevent issue when injecting to [data-id])
                    key = key.replace(/[^a-zA-Z0-9]/g, "_");
                }

                if(!parent.hasOwnProperty(key)) {
                    if(i < n-1) {
                        //  no data (data are stored in children)
                        parent[key] = {'_id': parent_id + key, '_parent_id': parent_id, '_key': key, '_label': label, '_level': level};
                    }
                    else {
                        parent[key] = {'_id': parent_id + key, '_parent_id': parent_id, '_key': key, '_label': label, '_level': level, '_data': []};
                    }
                    if(typeof group == 'object') {
                        if(group.hasOwnProperty('operation')) {
                            parent[key]['_operation'] = group.operation;
                        }
                        if(group.hasOwnProperty('operations')) {
                            parent[key]['_operations'] = group.operations;
                        }
                        if(group.hasOwnProperty('colspan')) {
                            parent[key]['_colspan'] = group.colspan;
                        }
                    }

                }

                parent_id = parent_id + key;
                parent = parent[key];
                ++level;
            }
            if( parent.hasOwnProperty('_data') && Array.isArray(parent['_data']) ) {
                parent['_data'].push(object);
                console.debug('LayoutList::feedListGroupObjects - added object', object.id, 'to group', parent['_id'], 'key', parent['_key']);
            }
        }
        return groups;
    }

    private applyGroupFoldState($tbody: any, group_by: any[]) {
        if(group_by.length == 0) {
            return;
        }

        const $fold_toggle = this.$layout.find('thead tr th.sb-group-cell');
        const has_open_config = group_by.some((group: any) => {
            return group !== null
                && typeof group === 'object'
                && group.hasOwnProperty('open');
        });
        const fallback_open = has_open_config ? false : !$fold_toggle.hasClass('folded');
        const first_level_open = this.getGroupLevelFoldState(group_by, 0, fallback_open);

        $fold_toggle.toggleClass('folded', !first_level_open);

        const folded_by_id: Record<string, boolean> = {};
        const visible_by_id: Record<string, boolean> = {};

        $tbody.find('.sb-group-row').each((index: number, elem: any) => {
            const $row = $(elem);
            const group_id = $row.attr('data-id');
            if(group_id === undefined) {
                return;
            }
            const level = parseInt(<string> $row.attr('data-level') ?? '0', 10);
            const is_open = this.getGroupLevelFoldState(group_by, level, fallback_open);

            $row.toggleClass('folded', !is_open);
            folded_by_id[group_id] = !is_open;
        });

        $tbody.children().each((index: number, elem: any) => {
            const $row = $(elem);
            const parent_group_id = <string> $row.attr('data-parent-id') ?? '';
            let visible = true;

            if(parent_group_id.length) {
                visible = !!visible_by_id[parent_group_id] && !folded_by_id[parent_group_id];
            }

            $row.toggle(visible);

            if($row.hasClass('sb-group-row')) {
                const group_id = $row.attr('data-id');
                if(group_id !== undefined) {
                    visible_by_id[group_id] = visible;
                }
            }
        });
    }

    private getGroupLevelFoldState(group_by: any[], level: number, fallback_open: boolean): boolean {
        const group = group_by[level] ?? null;

        if(group !== null && typeof group === 'object' && group.hasOwnProperty('open')) {
            return !!group.open;
        }

        return fallback_open;
    }

    public prependObject(object: any, actions: any[] = []) {
        let $tbody = this.$layout.find('tbody');

        let $row = this.feedListCreateObjectRow(object);

        // Check if an sb-action-cell already exists in $row
        let $actions_cell = $row.find('.sb-action-cell').empty();
        if($actions_cell.length === 0) {
            $actions_cell = $('<td/>').addClass('sb-action-cell').css({'text-overflow': 'unset'});
        }

        for(let action of actions) {
            let $action_button = UIHelper.createButton(this.uuid + '_action-view-' + action.id + '-' + object.id, '', 'icon', action.icon ?? 'done');
            if(action.hasOwnProperty('color')) {
                $action_button.css({'color': action.color});
            }
            this.decorateActionButton($action_button, action, object);
            $actions_cell.append($action_button);
        }

        $row.append($actions_cell);

        // decorate
        $row.find('td').addClass('mdc-data-table__cell');
        $tbody.prepend($row);
    }

    /**
     *
     * @param object
     * @param parent_group_id A string used as DOM id that allows to retrieve parent node.
     * @returns
     */
    private feedListCreateObjectRow(object: any, parent_group_id: string = '') {
        let view_schema = this.view.getViewSchema();

        let view_fields = this.view.getViewFields();
        let model_fields = this.view.getModelFields();
        let translation = this.view.getTranslation();

        const user = this.view.getUser();

        let group_by = this.view.getGroupBy();

        let $row = $('<tr/>')
            .addClass('sb-view-layout-list-row')
            .attr('data-parent-id', parent_group_id)
            .attr('data-id', object.id ?? 0)
            .attr('data-edit', '0')
            // dispatch value setter
            .on('_setValue', (event: any, field: string, value: any) => {
                console.log('Received _setValue event on row ', object.id, field, value);
                let widget = this.model_widgets[object.id][field];
                widget.change(value);
            })
            // open form view on click
            .on('click', async (event:any) => {
                let $this = $(event.currentTarget);
                // discard virtual objects
                if(!object.hasOwnProperty('id') || object.id <= 0) {
                    console.debug('object with no id: ignoring onclick');
                    return;
                }
                const interactions = view_schema.layout?.interactions ?? (view_schema.interactions ?? {});
                // #todo - handle other interactions (`open`, `navigate`, `autofocus`, `click_right`, `ctrl_click_right`, `dblclick`, `dblclick_right`)
                if(event.ctrlKey || event.metaKey) {
                    if(interactions.hasOwnProperty('ctrl_click') && interactions.ctrl_click === false) {
                        console.debug('view with explicit discard of ctrl_click event');
                        return;
                    }

                    const context = JSON.stringify({
                        entity: this.view.getEntity(),
                        type: 'form',
                        name: this.view.getName(),
                        domain: ['id', '=', object.id]
                    });

                    const url = new URL(window.location.href);
                    const usesHashRouting = /^#\//.test(url.hash);
                    if(usesHashRouting) {
                        // example: /app/#/?context=...
                        url.hash = `/?${new URLSearchParams({context})}`;
                    }
                    else {
                        // example: /app/current-route?context=...
                        url.searchParams.set('context', context);
                        url.hash = '';
                    }
                    window.open(url.toString(), '_blank', 'noopener');
                    return;
                }
                if(interactions.hasOwnProperty('click') && interactions.click === false) {
                    console.debug('view with explicit discard of click event');
                    return;
                }
                if(this.view.getPurpose() == 'add' || this.view.getPurpose() == 'select') {
                    this.addToSelection([object.id]);
                    this.view.triggerAction('ACTION.SELECT');
                    return;
                }
                // discard click when row is being edited
                if($this.attr('data-edit') == '0') {
                    this.view.setActiveObjectId(object.id);

                    let childViewSchema = await ApiService.getView(this.view.getEntity(), 'form' + '.' + this.view.getName());
                    // fallback to view mode if `header.actions.ACTION.EDIT` is set to false
                    let mode = this.view.getMode();
                    if(childViewSchema.hasOwnProperty('header') && childViewSchema.header.hasOwnProperty('actions')) {
                        if(childViewSchema.header.actions.hasOwnProperty('ACTION.EDIT') && childViewSchema.header.actions['ACTION.EDIT'] === false) {
                            mode = 'view';
                        }
                    }

                    let config: any = {
                            entity: this.view.getEntity(),
                            type: 'form',
                            name: this.view.getName(),
                            mode: mode,
                            domain: ['id', '=', object.id]
                        };
                    // if current list is a widget, reload content after child context has been closed
                    if(this.view.getPurpose() === 'widget') {
                        config.callback = (data: any) => {
                            // trigger a refresh of the current view
                            this.view.onchangeView();
                        };
                    }

                    this.openContext(config);
                }
            })
            // toggle mode for all cells in row
            .on( '_toggle_mode', async (event: any, mode: string = 'view') => {
                console.debug('Layout - received toggle_mode', mode, this);
                let $this = $(event.currentTarget);

                $this.find('td.sb-widget-cell').each( (index: number, elem: any) => {
                    let $cell = $(elem);
                    let field: any = $cell.attr('data-field');
                    let widget = this.model_widgets[object.id][field];

                    // switch to given mode
                    if(widget.getMode() == mode) {
                        return;
                    }

                    $cell.empty();

                    let visible = true;
                    let config = widget.getConfig();
                    // handle visibility tests (domain)
                    if(config.hasOwnProperty('visible')) {
                        visible = evaluateConditionalValue(config.visible, object, user, {}, this.getEnv());
                    }

                    /*
                    // #memo - a hidden widget can become visible as a result of an onchange event: it should always be displayed according to row mode
                    if(!visible) {
                        return;
                    }
                    */

                    let $widget = widget.setMode(mode).render();

                    $cell.append($widget);

                    // handle special situations that allow cell content to overflow
                    if(widget.getType() == 'boolean') {
                        $cell.addClass('allow-overflow');
                    }

                    if(mode == 'edit') {

                        if(this.view.getPurpose() == 'widget') {
                            // selection actions are not shown : add inline action buttons
                            console.log('we should add action buttons on this line');
                        }

                        // setup listener for objet changes
                        $widget.on('_updatedWidget', async (event: any, refresh: boolean = true) => this.updatedWidget(event, refresh) );
                    }
                });
            });

        if(object.hasOwnProperty('order')) {
            $row.attr('data-order', object.order);
        }

        // for lists in edit mode (excepted widgets), add a checkbox
        // #todo - in some cases we should be able to perform a custom action on elements from widget lists : use embedded actions (?)
        if(this.view.getPurpose() != 'widget' || this.view.getMode() == 'edit') {
            UIHelper.createTableCellCheckbox(this.uuid + '_object' + object.id)
                .addClass('sb-view-layout-list-row-checkbox')
                .appendTo($row)
                .find('input')
                .attr('data-id', object.id)
                .on('click', (event:any) => {
                    // wait for widget to update and notify about change
                    setTimeout( () => this.view.onchangeSelection(this.getSelected()) );
                    // prevent handling of click on parent `tr` element
                    event.stopPropagation();
                });
        }

        if(group_by.length > 0) {
            // add a cell for the toggle chevron column
            $row.append( $('<td/>') );
        }

        // for each field, create a widget, append to a cell, and append cell to row
        let is_first:boolean = true;
        for(let item of view_schema.layout.items) {

            let config = WidgetFactory.getWidgetConfig(this.view, item.value, translation, model_fields, view_fields);

            if(!config) {
                continue;
            }

            // ignore non-visible fields
            if(config.hasOwnProperty('visible') && (!config.visible || config.visible === 'false')) {
                continue;
            }

            let value = object[item.value];

            // for relational fields, we need to check if the Model has been fetched
            if(['one2many', 'many2one', 'many2many'].indexOf(config.type) > -1) {

                // if widget has a domain, parse it using current object and user
                if(config.hasOwnProperty('original_domain')) {
                    let tmpDomain = new Domain(config.original_domain);
                    config.domain = tmpDomain.parse(object, user, {}, this.getEnv()).toArray();
                }
                else {
                    config.domain = [];
                }
                config.object = object;

                // by convention, `name` subfield is always loaded for relational fields
                if(config.type == 'many2one') {
                    value = (object[item.value] && object[item.value].hasOwnProperty('name')) ? object[item.value]['name'] : '';
                    config.object_id = (object[item.value] && object[item.value].hasOwnProperty('id')) ? object[item.value]['id'] : 0;
                }
                else {
                    // Model do not load o2m and m2m fields : these are handled by sub-views
                    // value = object[item.value].map( (o:any) => o.name).join(', ');
                    // value = (value.length > 35)? value.substring(0, 35) + "..." : value;
                    value = "...";
                    // we need the current object id for new objects creation
                    config.object_id = object.id;
                }
            }
            // scalar field
            else {
                // parse widget style in config (if any)
                if(config.hasOwnProperty('styles') && Array.isArray(config.styles)) {
                    let resolvedStyles = {};
                    for(const styleSet of config.styles) {
                        let visible: boolean = true;
                        if(typeof styleSet.visible === 'boolean') {
                            visible = styleSet.visible;
                        }
                        else if(Array.isArray(styleSet.visible)) {
                            const domain = new Domain(styleSet.visible);
                            visible = domain.evaluate(object, user, {}, this.getEnv());
                        }

                        if(visible) {
                            resolvedStyles = { ...resolvedStyles, ...(styleSet.apply ?? {})};
                        }
                    }
                    config.styles = resolvedStyles;
                }
            }

            let widget: Widget = WidgetFactory.getWidget(this, config.type, '', '', config);
            widget.setValue(value);
            widget.setReadonly(
                evaluateConditionalValue(config.readonly ?? false, object, user, {}, this.getEnv(), false)
            );
            widget.setIsFirst(is_first);
            is_first = false;

            // store widget in widgets Map, using widget id as key (there are several rows for each field)
            if(typeof this.model_widgets[object.id] == 'undefined') {
                this.model_widgets[object.id] = {};
            }
            // store widget: use id and field as keys for storing widgets (current layout is for a single entity)
            this.model_widgets[object.id][item.value] = widget;

            let visible = true;
            // handle visibility tests (domain)
            if(config.hasOwnProperty('visible')) {
                visible = evaluateConditionalValue(config.visible, object, user, {}, this.getEnv());
            }

            // #memo - class is added by decorateTable() call in feed() method
            let $cell = $('<td/>').addClass('sb-widget-cell')
                .attr('data-type', config.type)
                .attr('data-field', item.value);

            if(visible) {
                $cell.append(widget.render());
            }

            if (['right', 'center'].includes(config.align)) {
                $cell.css({'text-align': config.align});
            }

            $row.append($cell);
        }
        if(parent_group_id && parent_group_id.length) {
            $row.hide();
        }
        return $row;
    }

    private feedListCreateGroupRow(group:any, $tbody:any) {
        let schema = this.view.getViewSchema();
        let model_fields = this.view.getModelFields();
        let viewModel = this.view.getModel();

        let label: string = (group.hasOwnProperty('_label')) ? group['_label'] : '';
        let level: string = (group.hasOwnProperty('_level')) ? group['_level'] : '';
        let prefix: string = '';
        let suffix: string = '';

        let children_count = 0;
        let parent_group_id = group['_parent_id'];

        if(parent_group_id && parent_group_id.length > 0) {
            let $prev_td = $tbody.find("[data-id='" + parent_group_id + "']").find('.sb-group-cell-label').first();
            if($prev_td) {
                prefix = <string> $prev_td.attr('title') + ' › ';
            }
        }

        if(group.hasOwnProperty('_data')) {
            children_count = group['_data'].length;
        }

        if(group.hasOwnProperty('_operation')) {
            let value = this.computeOperation(group._operation, group);
            suffix = '[' + this.formatOperationValue(group._operation, value) + ']';
        }

        const row_uuid: string = UIHelper.getUuid();
        let $row = $('<tr/>')
            .addClass('sb-view-layout-list-row sb-group-row folded')
            .attr('data-parent-id', parent_group_id)
            .attr('data-id', group['_id'])
            .attr('data-key', group['_key'])
            .attr('data-label', group['_label'])
            .attr('data-level', group['_level'])
            .attr('data-children-count', children_count)
            .attr('id', row_uuid);

        if(this.view.getPurpose() != 'widget' || this.view.getMode() == 'edit') {
            let $checkbox = UIHelper.createTableCellCheckbox(row_uuid).addClass('sb-view-layout-list-row-checkbox');
            $checkbox.find('input').on('click', (event:any) => {
                event.stopPropagation();

                let $tbody = this.$layout.find('tbody');
                let checked = $checkbox.find('input').prop('checked');

                let selection:any[] = [];

                $tbody.find("[data-parent-id='" + group['_id'] + "']").each( (index:number, elem:any) => {
                    let $this = $(elem);
                    if($this.hasClass('sb-group-row')) {
                        let subchecked = $this.children().first().find('input').prop('checked');
                        if(checked != subchecked) {
                            $this.children().first().find('input').trigger('click');
                        }
                    }
                    else {
                        selection.push(parseInt(<string> $this.children().first().find('input').attr('data-id'), 10));
                    }
                });

                if(checked) {
                    this.addToSelection(selection);
                }
                else {
                    this.removeFromSelection(selection);
                }
            });
            $row.append($checkbox);
        }

        // compute colspan: default to full row
        let visible_columns = schema.layout.items.filter( (item: any) => item.visible !== false);

        let colspan = group['_colspan'] ?? visible_columns.length;

        $row.append( $('<td />')
                .addClass('sb-group-cell')
                .css({'padding-left': '' + (12 + parseInt(level) * 4) + 'px)'})
                .append( $('<i/>').addClass('material-icons sb-toggle-button').text('chevron_right') )
            );

        $row.append( $('<td/>')
                .attr('title', prefix + label)
                .attr('colspan', colspan)
                .addClass('sb-group-cell sb-group-cell-label')
                .append('<div style="display: flex;"> <div style="overflow: hidden;text-overflow: ellipsis;">' + prefix + ' <span>' + label + '</span></div>'+'<div style="font-weight: 500; margin-left: 20px;">' + suffix + '</div></div>')
            );

        // append remaining cells, and inject operations, if any
        for(let i = 0, j = 1, n = schema.layout.items.length; i < n; ++i) {
            if(schema.layout.items[i].hasOwnProperty('visible') && schema.layout.items[i].visible === false) {
                // hidden column
                continue;
            }
            if(j <= colspan) {
                ++j;
                continue;
            }
            let column = schema.layout.items[i].value;
            let type = viewModel.getFinalType(column);
            let value = '';
            let align = 'right';
            if(group.hasOwnProperty('_operations') && group._operations.hasOwnProperty(column)) {
                let operation = group._operations[column]?.operation;
                if(typeof operation === 'string') {
                    operation = [operation, column];
                }
                let usage = group._operations[column]?.usage ?? null;
                let result = this.computeOperation(operation, group, usage);
                value = this.formatOperationValue(operation, result, type ?? 'string', usage);
                align = group._operations[column]?.align ?? align;
            }
            $row.append( $('<td/>')
                    .addClass('sb-group-cell sb-group-cell-label sb-widget-cell')
                    .attr('data-type', type)
                    .attr('data-column', column)
                    .append('<div class="sb-widget-mode-view" style="width: 100%; text-align: ' + align + '; font-weight: bold;">' + value + '</div>')
                );
        }

        $row.on('click', () => {
            let $tbody = this.$layout.find('tbody');
            let group_id = $row.attr('data-id');
            if($row.hasClass('folded')){
                $row.removeClass('folded');
                $tbody.find("[data-parent-id='" + group_id + "']").each( (index:number, elem:any) => {
                    let $this = $(elem);
                    if($this.hasClass('sb-group-row')) {
                        $this.trigger('show');
                    }
                    else {
                        $this.show();
                    }
                });
            }
            else {
                $row.addClass('folded');
                $tbody.find("[data-parent-id='" + group_id + "']").each( (index:number, elem:any) => {
                    let $this = $(elem);
                    if($this.hasClass('sb-group-row')) {
                        $this.trigger('hide');
                    }
                    else {
                        $this.hide();
                    }
                });
            }
        });

        $row.on('show', () => {
            let $tbody = this.$layout.find('tbody');

            let group_id = $row.attr('data-id');
            $row.show();
            $tbody.find("[data-parent-id='" + group_id + "']").each( (index:number, elem:any) => {
                let $this = $(elem);
                if($this.hasClass('sb-group-row')) {
                    // $this.trigger('show');
                }
                else if(!$row.hasClass('folded')) {
                    $this.show();
                }
            });
        });

        $row.on('hide', () => {
            let $tbody = this.$layout.find('tbody');
            let group_id = $row.attr('data-id');
            $row.hide();
            $tbody.find("[data-parent-id='" + group_id + "']").each( (index:number, elem:any) => {
                let $this = $(elem);
                if($this.hasClass('sb-group-row')) {
                    $this.trigger('hide');
                }
                else {
                    $this.hide();
                }
            });
        });

        if(parent_group_id && parent_group_id.length) {
            $row.hide();
        }

        return $row;
    }

    private computeOperation(operation: any, group: any, usage?: string | null): number {
        if(!operation) {
            return 0;
        }

        if(typeof operation === 'string') {
            operation = [operation];
        }

        if(Array.isArray(operation)) {
            const [op, ...args] = operation;

            switch(op) {
                case 'SUM':
                case 'COUNT':
                case 'MIN':
                case 'MAX':
                case 'AVG':
                    return this.computeOperationOnField(op, args[0], group, usage);

                case 'DIFF':
                    return this.computeOperation(args[0], group)
                        - this.computeOperation(args[1], group);
            }
        }

        return 0;
    }

    private computeOperationOnField(op_type: string, op_field: any, group: any, usage?: string | null): number {
        op_field = this.normalizeOperationField(op_field);

        if(!op_field) {
            if(op_type === 'COUNT') {
                return this.getGroupObjectCount(group);
            }
            return 0;
        }

        let viewSchema = this.view.getViewSchema();
        const item = viewSchema.layout?.items.find( (item: any) => item.value === op_field );
        const model_def = this.view.getModelFields()[op_field] ?? null;
        const data = this.getGroupData(group, op_field);
        usage = usage ?? item?.usage ?? model_def?.usage ?? null;

        if(op_type === 'COUNT') {
            return data.filter(v => v !== null && v !== undefined).length;
        }

        let result: number = 0;
        let i: number = 0;

        for(let val of data) {
            if(
                usage == 'time'
                || usage == 'time/plain'
                || item?.type == 'time'
                || item?.result_type == 'time'
                || model_def?.type == 'time'
                || model_def?.result_type == 'time'
            ) {
                const time_str = (typeof val === 'string') ? val : '';
                const [hours, minutes, seconds] = time_str.split(':').map(Number);
                val = (hours || 0) * 3600 + (minutes || 0) * 60 + (seconds || 0);
            }

            if(val === null || val === undefined) {
                continue;
            }

            switch(op_type) {
                case 'SUM':
                    val = Number(val);
                    if(Number.isNaN(val)) {
                        break;
                    }
                    result = this.getRoundedValueFromUsage(
                        result + this.getRoundedValueFromUsage(val, usage),
                        usage
                    );
                    break;

                /*
                // #memo - this should have already been handled above
                case 'COUNT':
                    ++result;
                    break;
                */

                case 'MIN':
                    if(i == 0 || val < result) {
                        result = val;
                    }
                    break;

                case 'MAX':
                    if(i == 0 || val > result) {
                        result = val;
                    }
                    break;

                case 'AVG':
                    result += (val - result) / (i+1);
                    break;
            }

            ++i;
        }

        return result;
    }

    protected getRoundedValueFromUsage(value: number, usage?: string | null): number {
        if(usage && (usage.indexOf('amount/percent') >= 0 || usage.indexOf('amount/rate') >= 0)) {
            return EnvService.roundNumber(value, 2);
        }

        if(usage && usage.indexOf('amount/money') >= 0) {
            return EnvService.roundFinancialNumber(value);
        }

        if(usage && usage.indexOf('number/real') >= 0) {
            const match = usage.match(/number\/real:(\d+(\.\d+)?)/);
            if(match) {
                const number_parts = match[1].split('.');
                const precision = parseInt(number_parts.length >= 2 ? number_parts[1] : number_parts[0], 10);
                return EnvService.roundNumber(value, precision);
            }
        }

        return EnvService.roundNumber(value);
    }

    private formatOperationValue(operation: any, value: number, fallbackType: string = 'string', usage?: string | null): string {
        const op_field = this.getOperationField(operation);
        const op_type = this.getOperationType(operation);

        let type: string | null = fallbackType;
        if(op_field) {
            type = this.view.getModel().getFinalType(op_field);
        }
        else if(op_type === 'COUNT') {
            type = 'integer';
        }

        usage = this.getOperationUsage(operation, usage);
        if(usage) {
            type = WidgetFactory.getTypeFromUsage(usage, type ?? 'string');
        }

        return Widget.toString(type ?? 'string', value, usage);
    }

    private getOperationType(operation: any): string | null {
        if(typeof operation === 'string') {
            return operation;
        }

        if(Array.isArray(operation)) {
            return operation[0] ?? null;
        }

        return null;
    }

    private getOperationField(operation: any): string | null {
        if(!Array.isArray(operation)) {
            return null;
        }

        const [op, ...args] = operation;

        switch(op) {
            case 'SUM':
            case 'COUNT':
            case 'MIN':
            case 'MAX':
            case 'AVG':
                return this.normalizeOperationField(args[0]);

            case 'DIFF':
                return this.getOperationField(args[0]) ?? this.getOperationField(args[1]);
        }

        return null;
    }

    private getOperationUsage(operation: any, usage?: string | null): string | null {
        const op_field = this.getOperationField(operation);
        if(!op_field) {
            return usage ?? null;
        }

        const viewSchema = this.view.getViewSchema();
        const item = viewSchema.layout?.items.find( (item: any) => item.value === op_field );
        const model_def = this.view.getModelFields()[op_field] ?? null;

        return usage ?? item?.usage ?? model_def?.usage ?? null;
    }

    private normalizeOperationField(op_field: any): string | null {
        if(typeof op_field !== 'string' || !op_field.length) {
            return null;
        }

        if(op_field.startsWith('object.')) {
            return op_field.substring('object.'.length);
        }

        return op_field;
    }

    private getGroupObjectCount(group: any): number {
        if(group.hasOwnProperty('_data') && Array.isArray(group['_data'])) {
            return group['_data'].length;
        }

        let count = 0;
        for(let key of Object.keys(group)) {
            if(key.charAt(0) == '_') {
                continue;
            }
            count += this.getGroupObjectCount(group[key]);
        }

        return count;
    }

    private getGroupData(group: any, field: string) {
        let data: any[] = [];
        if(group.hasOwnProperty('_data')) {
            for(let obj of group['_data']) {
                if(obj.hasOwnProperty(field)) {
                    data.push(obj[field]);
                }
            }
        }
        else {
            let keys = Object.keys(group);
            for(let key of keys) {
                // ignore special keys (used for group properties)
                if(key.charAt(0) == '_') {
                    continue;
                }
                // add object or array
                data = [...data, ...this.getGroupData(group[key], field)];
            }
        }
        return data;
    }

    private async updatedWidget(event: any, refresh: boolean = true) {
        console.debug('Layout - received _updatedWidget event', event, refresh);
        event.stopPropagation();

        const translation = this.view.getTranslation();
        const user = this.view.getUser();

        const $widgetElem = $(event.target).closest('.sb-widget');
        const $parentRow  = $widgetElem.closest('tr');
        const field = $widgetElem.data('field');
        const object_id: number = parseInt($parentRow.attr('data-id') ?? '0', 10);

        const [object] = await this.view.getModel().get([object_id]);
        const widget = this.model_widgets[object_id]?.[field];

        if(!widget) {
            console.warn('updatedWidget: widget not found', object_id, field);
            return;
        }
        this.clearFieldError(object.id, field);

        let values: any = {};

        values[field] = widget.getValue();
        let model_fields: any = {};
        let current_object: any = {...object, ...values};

        // if value is less than 1k, relay onchange to server
        // #todo - choose a proportionate (objectivable) limit
        if(String(widget.getValue()).length < 1000) {
            // relay the change to back-end through onupdate
            try {
                // #todo - add support for dynamic view_schema (ex. filter or update selection of selectable fields, based on value from other fields)
                const result = await ApiService.call('?do=model_onchange', {
                        entity: this.view.getEntity(),
                        view_id: this.view.getId(),
                        changes: this.view.getModel().export(values, current_object),
                        values: this.getOnchangeValues(current_object),
                        lang: this.view.getLang()
                    });

                if(typeof result === 'object' && result != null) {
                    this.updateFieldErrorsFromOnchange(object.id, result);

                    for(let changed_field of Object.keys(result)) {

                        let changed_field_type: string | null = this.view.getModel().getFinalType(changed_field);
                        const is_field_descriptor = this.isOnchangeFieldDescriptor(result[changed_field], changed_field_type);
                        // if some changes are returned from the back-end, append them to the view model update
                        if(typeof result[changed_field] === 'object' && result[changed_field] !== null) {
                            if(is_field_descriptor) {
                                model_fields[changed_field] = {...result[changed_field]};
                                delete model_fields[changed_field].errors;
                            }

                            if(['many2one', 'many2many'].includes(changed_field_type ?? '') && result[changed_field].hasOwnProperty('domain')) {
                                if(!model_fields.hasOwnProperty(changed_field) || typeof model_fields[changed_field] !== 'object') {
                                    model_fields[changed_field] = result[changed_field];
                                }
                                // #todo - using original_domain is probability no longer necessary (see above)
                                // force changing original_domain
                                model_fields[changed_field].original_domain = result[changed_field].domain;
                                this.view.updateModelField(changed_field, 'domain', result[changed_field].domain);
                            }

                            if(result[changed_field].hasOwnProperty('value')) {
                                values[changed_field] = result[changed_field].value;
                            }
                            else if(changed_field_type == 'many2one' && !is_field_descriptor) {
                                console.debug('assigning value for ', changed_field);
                                // #memo - m2o widgets use an object as value
                                values[changed_field] = result[changed_field];
                            }
                            else if(changed_field_type == 'many2many') {
                                // m2m is a list of positive or negative integers
                                if(Array.isArray(result[changed_field])) {
                                    values[changed_field] = result[changed_field];
                                }
                            }

                            if(result[changed_field].hasOwnProperty('selection')) {
                                // special case of a descriptor providing a selection
                                // #memo - this is because a string with selection is handled in a distinct way (WidgetSelect)
                                let normalize_selection = WidgetFactory.getNormalizedSelection(translation, changed_field, result[changed_field].selection);
                                // 1) set virtual `values` property (used by WidgetSelect) to assign & refresh the widget accordingly
                                model_fields[changed_field].values = normalize_selection;
                                // 2) update view model in case selection is added on another widget type (WidgetString, WidgetInteger, ...)
                                this.view.updateModelField(changed_field, 'selection', normalize_selection);
                            }
                        }
                        else {
                            values[changed_field] = result[changed_field];
                            // model_fields is for schema updates only → never store null
                            if(result[changed_field] !== null && typeof result[changed_field] === 'object') {
                                model_fields[changed_field] = result[changed_field];
                            }
                        }
                    }
                }
            }
            catch(response) {
                // ignore faulty responses
                console.warn('unable to send onchange request', response);
            }
        }

        current_object = {...object, ...values};

        // update model schema of the view if necessary
        if(Object.keys(model_fields).length > 0) {
            // we need to retrieve the widget based on the field name
            for(let widget_index of Object.keys(this.model_widgets[object.id])) {
                let widget = this.model_widgets[object.id][widget_index];
                let field = widget.config.field;
                if( model_fields.hasOwnProperty(field)
                    && model_fields[field] !== null
                    && typeof model_fields[field] === 'object'
                ) {
                    for(let property of Object.keys(model_fields[field])) {
                        widget.config[property] = model_fields[field][property];
                        widget.config.changed = true;
                    }
                }
            }
        }

        // update values of widgets impacted by onchange
        if(Object.keys(values).length > 0) {
            for(let widget_index of Object.keys(this.model_widgets[object.id])) {
                let widget = this.model_widgets[object.id][widget_index];
                let field = widget.config.field;
                if(values.hasOwnProperty(field)) {
                    widget.setValue(values[field]);
                }
                if(['one2many', 'many2one', 'many2many'].indexOf(widget.config.type) > -1) {
                    if(widget.config.hasOwnProperty('original_domain')) {
                        let tmpDomain = new Domain(widget.config.original_domain);
                        widget.config.domain = tmpDomain.parse(current_object, user, {}, this.getEnv()).toArray();
                    }
                    else {
                        widget.config.domain = [];
                    }
                    widget.config.object = current_object;
                }

                // #memo - this differ from FORM view, since we cannot perform a layout refresh
                let $targetCell = $parentRow.find(
                        `td.sb-widget-cell[data-field="${field}"]`
                    )
                    .first();

                if(!$targetCell.length) {
                    continue;
                }

                let visible = true;
                if(widget.config.hasOwnProperty('visible')) {
                    visible = evaluateConditionalValue(widget.config.visible, current_object, user, {}, this.getEnv());
                }

                widget.setReadonly(
                    evaluateConditionalValue(widget.config.readonly ?? false, current_object, user, {}, this.getEnv(), false)
                );

                $targetCell.empty();

                if(visible) {
                    let $widget = widget.render();
                    // setup listener for objet changes
                    $widget.on('_updatedWidget', async (event: any, refresh: boolean = true) => this.updatedWidget(event, refresh));
                    $targetCell.append($widget);
                    console.debug('retrieved target cell, and assigning widget', $targetCell, widget);
                }
            }

            // propagate model change, without requesting a layout refresh (we're in inline edit and we don't want to refresh the whole view)
            this.view.getModel().change([object.id], values);
        }

        this.refreshFieldMarks(object.id);

    }
}
