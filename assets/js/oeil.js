const M$ = s => document.querySelector(s), M$$ = s => [...document.querySelectorAll(s)];
function enhancePasswordFields() {
    M$$('input[type="password"]').forEach(input => {
        let wrapper = input.closest('.password-field');
        if (!wrapper) {
            wrapper = document.createElement('div');
            wrapper.className = 'password-field';
            wrapper.setAttribute('placeholder', 'Mot de passe');
            wrapper.setAttribute('autoComplete', 'current-password');
            wrapper.setAttribute('required', '');
            input.parentNode.insertBefore(wrapper, input);
            wrapper.appendChild(input);
        }
        if (!wrapper.querySelector('.password-toggle')) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'password-toggle';
            button.setAttribute('aria-label', 'Afficher le mot de passe');
            button.innerHTML = '<i class="far fa-eye" aria-hidden="true"></i>';
            wrapper.appendChild(button);
        }
    });
}
document.addEventListener('click', event => {
    const button = event.target.closest('.password-toggle');
    if (!button) return;
    const wrapper = button.closest('.password-field');
    const input = wrapper?.querySelector('input');
    if (!input) return;
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-label', visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
    const icon = button.querySelector('i');
    if (icon) icon.className = visible ? 'far fa-eye-slash' : 'far fa-eye';
});
enhancePasswordFields();