export const PAYMENT_METHODS = [
 {id:'venmo', label:'Venmo', verification:'verified in Venmo'},
 {id:'venmo-balance', label:'Venmo balance', verification:'existing funds'},
 {id:'paypal', label:'PayPal', verification:'verified in PayPal'},
 {id:'cash', label:'Cash', verification:'received at the register'},
 {id:'apple-cash', label:'Apple Cash', verification:'verified in Wallet'},
];

export function isPaymentMethod(value){
 return PAYMENT_METHODS.some(method=>method.id===value);
}

export function paymentMethodLabel(value){
 return PAYMENT_METHODS.find(method=>method.id===value)?.label||'Unknown method';
}

export function hasEmailReceipts(method){
 return method==='venmo'||method==='paypal';
}
