/** From MDL */
declare var componentHandler: any;

// declare function moment(date: any): any;

/** Modules loaded for their side effects by Webpack. */
declare module '*.css';
declare module 'moment/locale/*';



/** From JQuery custom widgets */
interface JQuery {
    daterangepicker(options?: any, callback?: Function) : any;
    timepicker(options?: any, callback?: Function) : any;
}
