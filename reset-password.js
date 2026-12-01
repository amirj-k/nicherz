const supabaseClient = window.supabaseClient;

const resetForm =
    document.getElementById("resetPasswordForm");

const message =
    document.getElementById("message");

const resetBtn =
    document.getElementById("resetBtn");


resetForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const password =
        document.getElementById("password")
            .value;

    const confirmPassword =
        document.getElementById("confirmPassword")
            .value;

    message.textContent = "";


    if (!password || !confirmPassword) {

        message.textContent =
            "هر دو رمز عبور را وارد کن.";

        return;
    }


    if (password !== confirmPassword) {

        message.textContent =
            "رمزهای عبور یکسان نیستند.";

        return;
    }


    if (password.length < 6) {

        message.textContent =
            "رمز عبور باید حداقل ۶ کاراکتر باشد.";

        return;
    }


    resetBtn.disabled = true;
    resetBtn.textContent = "در حال به‌روزرسانی…";


    try {

        const { error } =
            await supabaseClient.auth.updateUser({
                password: password
            });


        if (error) {

            console.error(
                "Supabase password update error:",
                error
            );

            message.textContent =
                error.message;

            return;
        }


        message.textContent =
            "رمز عبور با موفقیت به‌روزرسانی شد.";


        resetForm.reset();


        setTimeout(() => {
            window.location.href = "/login";
        }, 1500);


    } catch (error) {

        console.error(
            "Unexpected error:",
            error
        );

        message.textContent =
            "مشکلی پیش آمد. دوباره تلاش کن.";

    } finally {

        resetBtn.disabled = false;
        resetBtn.textContent =
            "به‌روزرسانی رمز عبور";
    }

});
