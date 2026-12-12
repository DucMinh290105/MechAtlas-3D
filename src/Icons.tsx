import type { ReactNode } from 'react';

type IconName = 'pump' | 'model' | 'down' | 'run' | 'pause' | 'view' | 'parts' | 'inside' | 'explode' | 'assembly' | 'reset' | 'close' | 'rotate' | 'zoom';
const drawings: Record<IconName, ReactNode> = {
 pump: <><path d="M14.7 5.2V2.8h5.1v2.8h-2.2l-.5 3.2a7.3 7.3 0 1 1-5.6-2.7h2.2"/><circle cx="10.5" cy="13.3" r="1.1"/><path d="M11 12a3 3 0 0 1 3.8-1.3m-3 3.2a3 3 0 0 1-.7 4m-1.9-4.2a3 3 0 0 1-3.1-2.6M5 21.1h11"/></>,
 model:<><path d="m12 3 7.9 4.4v9.2L12 21l-7.9-4.4V7.4L12 3Z"/><path d="m4.4 7.6 7.6 4.4 7.6-4.4M12 12v9"/></>,
 down:<path d="m6 9 6 6 6-6"/>,
 run:<path d="m8 4 12 8-12 8Z" fill="currentColor" stroke="none"/>,
 pause:<path d="M7 5h3.7v14H7zm6.3 0H17v14h-3.7z" fill="currentColor" stroke="none"/>,
 view:<><circle cx="12" cy="12" r="7.2"/><ellipse cx="12" cy="12" rx="3.4" ry="7.2"/><path d="M5 12h14m.8-5.6 1.3 1.4m-1.3 10 1.3-1.4M4.2 6.4 2.9 7.8m1.3 10-1.3-1.4"/></>,
 parts:<><path d="m12 3 8 4.5-8 4.5-8-4.5 8-4.5Zm-8 9 8 4.5 8-4.5M4 16.5l8 4.5 8-4.5"/></>,
 inside:<><path strokeDasharray="2.2 2" d="M4 14V7l8-4 8 4v7m0 3-8 4-8-4"/><path d="M6 12c1.9-2.4 3.8-3.5 6-3.5s4.1 1.1 6 3.5c-1.9 2.4-3.8 3.5-6 3.5S7.9 14.4 6 12Z"/><circle cx="12" cy="12" r="1.5"/></>,
 explode:<><path d="m8.5 8.5 3.5-2 3.5 2v4l-3.5 2-3.5-2v-4Zm-6.5-3h4.6M4.3 3.2l-2.3 2.3 2.3 2.3m17.7-2.3h-4.6m2.3-2.3 2.3 2.3-2.3 2.3M12 17v4m-2.1-2.1L12 21l2.1-2.1"/></>,
 assembly:<><path d="M8 4.3V8l4 2.3L16 8V4.3l-4-2.2-4 2.2Zm-4 9.1v4.5l8 4.1 8-4.1v-4.5l-8 4.1-8-4.1Zm0 0 4-2m12 2-4-2m-4 1.5v4.7"/></>,
 reset:<><path d="M4.5 8.5A8 8 0 1 1 4.9 16m-1.1-12v5.2H9"/><path d="M12 8.5v7M8.5 12h7"/></>,
 close:<path d="m6 6 12 12M18 6 6 18"/>,
 rotate:<><path d="M20.2 10.6A8.2 8.2 0 0 0 6 6.6L3.5 9m0-4v4h4m-3.7 4.4A8.2 8.2 0 0 0 18 17.4l2.5-2.4m0 4v-4h-4"/></>,
 zoom:<><circle cx="10.3" cy="10.3" r="5.8"/><path d="m14.6 14.6 5.4 5.4m-9.7-12.5v5.6m-2.8-2.8h5.6"/></>,
};

export function Icon({name,className}:{name:IconName;className?:string}){
 return <svg aria-hidden="true" focusable="false" className={className ? 'technical-icon '+className : 'technical-icon'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{drawings[name]}</svg>;
}
