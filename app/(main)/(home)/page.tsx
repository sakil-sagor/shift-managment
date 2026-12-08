import AuthLayout from "../auth/layout"
import SignupForm from "../auth/sign-up/signup-form"

const HomePage = () => {
  return (
    <div>
        <AuthLayout>
            <SignupForm />
        </AuthLayout>
    </div>
  )
}

export default HomePage